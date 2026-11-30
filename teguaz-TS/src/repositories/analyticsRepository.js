import pool from '../config/db.js';

function filters({ companyId, from, to }) {
  const values = [];
  const clauses = [];
  if (companyId) {
    values.push(companyId);
    clauses.push(`b.company_id = $${values.length}`);
  }
  if (from) {
    values.push(from);
    clauses.push(`t.trip_date >= $${values.length}::date`);
  }
  if (to) {
    values.push(to);
    clauses.push(`t.trip_date <= $${values.length}::date`);
  }
  return { values, where: clauses.length ? `AND ${clauses.join(' AND ')}` : '' };
}

export const analyticsRepository = {
  /**
   * Operational summary for a given scope (company + date range).
   *
   * Returned shape:
   *   summary: {
   *     trips, bookings, seats_sold, total_capacity, occupancy_pct,
   *     revenue, completed_trips, cancelled_trips
   *   }
   *   by_route: [{ origin, destination, bookings, revenue }, ...]
   *
   * occupancy_pct
   *   = seats_sold / total_capacity × 100, rounded to 1 decimal place.
   *   total_capacity is the sum of bus capacities for all trips in scope.
   *   NULL is returned when there are no trips (division-by-zero guard via NULLIF).
   *
   * total_capacity joins buses through trips — each trip has exactly one bus, so
   * the CTE sums bus.capacity once per trip, not per booking.  This prevents fan-out
   * from the bookings join multiplying capacity values.
   */
  async summary(scope = {}, client = pool) {
    const { values, where } = filters(scope);

    const { rows: [summary] } = await client.query(`
      WITH scoped_trips AS (
        SELECT t.id, t.trip_status, b.capacity
        FROM trips t
        INNER JOIN buses b ON b.id = t.bus_id
        WHERE 1 = 1 ${where}
      ), booking_totals AS (
        SELECT bk.id, bk.total_price, st.id AS trip_id
        FROM bookings bk
        INNER JOIN scoped_trips st ON st.id = bk.trip_id
        WHERE bk.booking_status IN ('CONFIRMED', 'CANCELLED')
      ), payment_totals AS (
        SELECT p.booking_id, SUM(p.amount) AS amount
        FROM payments p
        INNER JOIN booking_totals bt ON bt.id = p.booking_id
        WHERE p.payment_status = 'COMPLETED'
        GROUP BY p.booking_id
      ), seat_totals AS (
        SELECT bs.booking_id, COUNT(*) AS seats
        FROM booking_seats bs
        INNER JOIN booking_totals bt ON bt.id = bs.booking_id
        GROUP BY bs.booking_id
      ), capacity_totals AS (
        -- One row per trip — avoids multiplying capacity by booking count.
        SELECT SUM(capacity) AS total
        FROM scoped_trips
      )
      SELECT
        (SELECT COUNT(*) FROM scoped_trips)::int                                              AS trips,
        (SELECT COUNT(*) FROM booking_totals)::int                                            AS bookings,
        COALESCE((SELECT SUM(seats)  FROM seat_totals),    0)::int                            AS seats_sold,
        COALESCE((SELECT total       FROM capacity_totals),0)::int                            AS total_capacity,
        ROUND(
          COALESCE((SELECT SUM(seats) FROM seat_totals), 0) * 100.0
          / NULLIF((SELECT total FROM capacity_totals), 0),
          1
        )                                                                                     AS occupancy_pct,
        COALESCE((SELECT SUM(amount) FROM payment_totals), 0)::numeric                        AS revenue,
        (SELECT COUNT(*) FROM scoped_trips WHERE trip_status = 'COMPLETED')::int              AS completed_trips,
        (SELECT COUNT(*) FROM scoped_trips WHERE trip_status = 'CANCELLED')::int              AS cancelled_trips
    `, values);

    const { rows: byRoute } = await client.query(`
      SELECT r.origin, r.destination,
             COUNT(DISTINCT bk.id)::int                    AS bookings,
             COALESCE(SUM(p.paid_amount), 0)::numeric      AS revenue
      FROM trips t
      INNER JOIN buses b       ON b.id = t.bus_id
      INNER JOIN schedules s   ON s.id = t.schedule_id
      INNER JOIN routes r      ON r.id = s.route_id
      LEFT JOIN bookings bk    ON bk.trip_id = t.id AND bk.booking_status = 'CONFIRMED'
      LEFT JOIN (
        SELECT booking_id, SUM(amount) AS paid_amount
        FROM payments
        WHERE payment_status = 'COMPLETED'
        GROUP BY booking_id
      ) p ON p.booking_id = bk.id
      WHERE 1 = 1 ${where}
      GROUP BY r.origin, r.destination
      ORDER BY revenue DESC
    `, values);

    return { summary, by_route: byRoute };
  },

  async operationalReport(scope = {}, client = pool) {
    const report = await analyticsRepository.summary(scope, client);
    const { values, where } = filters(scope);
    const [monthlyResult, bookingStatusResult] = await Promise.all([
      client.query(`
        WITH scoped_trips AS (
          SELECT t.id, t.trip_date
          FROM trips t
          INNER JOIN buses b ON b.id = t.bus_id
          WHERE 1 = 1 ${where}
        ), monthly AS (
          SELECT
            date_trunc('month', st.trip_date)::date AS month_start,
            COUNT(DISTINCT st.id)::int AS trips,
            COUNT(DISTINCT bk.id)::int AS bookings,
            COALESCE(SUM(p.paid_amount), 0)::numeric AS revenue
          FROM scoped_trips st
          LEFT JOIN bookings bk ON bk.trip_id = st.id AND bk.booking_status IN ('CONFIRMED', 'CANCELLED')
          LEFT JOIN (
            SELECT booking_id, SUM(amount) AS paid_amount
            FROM payments
            WHERE payment_status = 'COMPLETED'
            GROUP BY booking_id
          ) p ON p.booking_id = bk.id
          GROUP BY date_trunc('month', st.trip_date)
        )
        SELECT to_char(month_start, 'YYYY-MM') AS month, trips, bookings, revenue
        FROM monthly
        ORDER BY month_start DESC
        LIMIT 24
      `, values),
      client.query(`
        SELECT bk.booking_status AS status, COUNT(*)::int AS count
        FROM bookings bk
        INNER JOIN trips t ON t.id = bk.trip_id
        INNER JOIN buses b ON b.id = t.bus_id
        WHERE bk.booking_status IN ('CONFIRMED', 'CANCELLED') ${where}
        GROUP BY bk.booking_status
        ORDER BY count DESC
      `, values),
    ]);

    return {
      ...report,
      monthly_trend: monthlyResult.rows.reverse(),
      booking_status: bookingStatusResult.rows,
    };
  },

  async auditLogs({ limit = 50, offset = 0, action = null } = {}, client = pool) {
    const values = [];
    let whereClause = '';
    if (action) {
      values.push(action);
      whereClause = `WHERE a.action = $${values.length}`;
    }
    values.push(Math.min(limit, 100));
    values.push(offset);

    const { rows } = await client.query(`
      SELECT a.id, a.action, a.metadata, a.created_at,
             a.actor_user_id, actor.full_name AS actor_name, actor.email AS actor_email, actor.role AS actor_role,
             a.target_user_id, target.full_name AS target_name, target.email AS target_email
      FROM admin_audit_log a
      LEFT JOIN users actor  ON actor.id  = a.actor_user_id
      LEFT JOIN users target ON target.id = a.target_user_id
      ${whereClause}
      ORDER BY a.created_at DESC
      LIMIT $${values.length - 1} OFFSET $${values.length}
    `, values);

    const { rows: [{ count }] } = await client.query(`SELECT COUNT(*) FROM admin_audit_log`);
    return { logs: rows, total: parseInt(count, 10) };
  },

  /**
   * Platform-wide financial summary.
   *
   * overview fields:
   *   gross_platform_volume        — sum of all COMPLETED payment amounts
   *   net_revenue                  — gross minus amounts refunded (REFUNDED status)
   *                                  This is the money the platform actually kept.
   *   platform_commission_rate     — the rate used for this run
   *   platform_commission_earned   — gross × rate
   *   net_operator_payable_total   — gross − commission
   *   refunded_volume              — sum of REFUNDED payment amounts
   *   refund_pending_volume        — sum of REFUND_PENDING payment amounts
   *   …counts for each status bucket
   *
   * net_revenue vs net_operator_payable_total
   *   net_revenue shows the platform's true collected amount after reversals.
   *   net_operator_payable_total shows what operators are owed after the platform
   *   takes its commission — these are different figures and both are meaningful.
   */
  async financeSummary(commissionRate = 0.08, client = pool) {
    const { rows: [totals] } = await client.query(`
      SELECT
        COALESCE(SUM(CASE WHEN payment_status = 'COMPLETED'     THEN amount ELSE 0 END), 0)::numeric AS gross_volume,
        COUNT(   CASE WHEN payment_status = 'COMPLETED'         THEN 1      END)::int                AS completed_payments,
        COALESCE(SUM(CASE WHEN payment_status = 'REFUNDED'      THEN amount ELSE 0 END), 0)::numeric AS refunded_volume,
        COUNT(   CASE WHEN payment_status = 'REFUNDED'          THEN 1      END)::int                AS refunded_count,
        COALESCE(SUM(CASE WHEN payment_status = 'REFUND_PENDING' THEN amount ELSE 0 END), 0)::numeric AS refund_pending_volume,
        COUNT(   CASE WHEN payment_status = 'REFUND_PENDING'    THEN 1      END)::int                AS refund_pending_count,
        COUNT(   CASE WHEN payment_status IN ('FAILED', 'PAYMENT_EXCEPTION') THEN 1 END)::int        AS failed_payments_count
      FROM payments
    `);

    const { rows: settlements } = await client.query(`
      SELECT
        c.id          AS company_id,
        c.company_name,
        c.status      AS company_status,
        COUNT(DISTINCT bk.id)::int        AS total_bookings,
        COALESCE(SUM(p.amount), 0)::numeric AS gross_revenue
      FROM bus_companies c
      LEFT JOIN buses      b  ON b.company_id  = c.id
      LEFT JOIN trips      t  ON t.bus_id       = b.id
      LEFT JOIN bookings   bk ON bk.trip_id     = t.id
                              AND bk.booking_status IN ('CONFIRMED', 'COMPLETED')
      LEFT JOIN payments   p  ON p.booking_id   = bk.id
                              AND p.payment_status = 'COMPLETED'
      GROUP BY c.id, c.company_name, c.status
      ORDER BY gross_revenue DESC
    `);

    const enrichedSettlements = settlements.map((s) => {
      const gross      = Number(s.gross_revenue)   || 0;
      const commission = Math.round(gross * commissionRate * 100) / 100;
      const netPayable = Math.max(0, gross - commission);
      return {
        ...s,
        gross_revenue:        gross,
        commission_rate:      commissionRate,
        commission_amount:    commission,
        net_operator_payable: netPayable,
        settlement_status:    gross > 0 ? 'READY_FOR_SETTLEMENT' : 'UP_TO_DATE',
      };
    });

    const gross              = Number(totals.gross_volume)    || 0;
    const refundedVolume     = Number(totals.refunded_volume) || 0;
    const platformCommission = Math.round(gross * commissionRate * 100) / 100;
    const netOperatorTotal   = Math.max(0, gross - platformCommission);
    // net_revenue = money actually collected after subtracting completed refunds.
    const netRevenue         = Math.max(0, gross - refundedVolume);

    return {
      overview: {
        gross_platform_volume:      gross,
        net_revenue:                netRevenue,
        platform_commission_rate:   commissionRate,
        platform_commission_earned: platformCommission,
        net_operator_payable_total: netOperatorTotal,
        completed_payments_count:   totals.completed_payments,
        refunded_volume:            refundedVolume,
        refunded_count:             totals.refunded_count,
        refund_pending_volume:      Number(totals.refund_pending_volume) || 0,
        refund_pending_count:       totals.refund_pending_count,
        failed_payments_count:      totals.failed_payments_count,
      },
      settlements: enrichedSettlements,
    };
  },

  async companiesComparison(client = pool) {
    const { rows } = await client.query(`
      SELECT
        c.id, c.company_name, c.email, c.phone, c.status, c.license_number, c.created_at,
        COUNT(DISTINCT b.id)::int  AS bus_count,
        COUNT(DISTINCT d.id)::int  AS driver_count,
        COUNT(DISTINCT t.id)::int  AS trip_count,
        COUNT(DISTINCT bk.id)::int AS booking_count,
        COUNT(DISTINCT CASE WHEN t.trip_status = 'CANCELLED' THEN t.id END)::int AS cancelled_trips,
        COUNT(DISTINCT CASE WHEN t.trip_status = 'COMPLETED' THEN t.id END)::int AS completed_trips,
        COALESCE(SUM(p.amount), 0)::numeric AS total_revenue
      FROM bus_companies c
      LEFT JOIN buses    b  ON b.company_id  = c.id
      LEFT JOIN drivers  d  ON d.company_id  = c.id
      LEFT JOIN trips    t  ON t.bus_id      = b.id
      LEFT JOIN bookings bk ON bk.trip_id    = t.id AND bk.booking_status = 'CONFIRMED'
      LEFT JOIN payments p  ON p.booking_id  = bk.id AND p.payment_status = 'COMPLETED'
      GROUP BY c.id, c.company_name, c.email, c.phone, c.status, c.license_number, c.created_at
      ORDER BY booking_count DESC, c.company_name ASC
    `);

    return rows.map((r) => {
      const trips            = Number(r.trip_count)    || 0;
      const cancelled        = Number(r.cancelled_trips) || 0;
      const cancellationRate = trips > 0 ? Math.round((cancelled / trips) * 100) : 0;
      return {
        ...r,
        total_revenue:        Number(r.total_revenue) || 0,
        cancellation_rate_pct: cancellationRate,
      };
    });
  },
};
