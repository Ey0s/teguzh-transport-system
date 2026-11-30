import pool from '../src/config/db.js';

const POPULAR_ROUTES = [
  { origin: 'Addis Ababa', destination: 'Hawassa', distance: 275, estimated_duration: 240, price: 350.00, dep: '06:00:00', arr: '10:00:00' },
  { origin: 'Addis Ababa', destination: 'Bahir Dar', distance: 510, estimated_duration: 540, price: 650.00, dep: '05:00:00', arr: '14:00:00' },
  { origin: 'Addis Ababa', destination: 'Dire Dawa', distance: 453, estimated_duration: 480, price: 580.00, dep: '06:30:00', arr: '14:30:00' },
  { origin: 'Addis Ababa', destination: 'Gondar', distance: 748, estimated_duration: 720, price: 850.00, dep: '04:30:00', arr: '16:30:00' },
  { origin: 'Addis Ababa', destination: 'Mekelle', distance: 780, estimated_duration: 780, price: 900.00, dep: '04:00:00', arr: '17:00:00' },
  { origin: 'Addis Ababa', destination: 'Jimma', distance: 352, estimated_duration: 300, price: 420.00, dep: '07:00:00', arr: '12:00:00' },
];

async function seed() {
  console.log('Seeding popular routes and schedules...');
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Get companies
    const compRes = await client.query('SELECT id, company_name FROM bus_companies');
    const companies = compRes.rows;
    if (companies.length === 0) throw new Error('No bus companies found');

    const selamComp = companies.find(c => c.company_name.toLowerCase().includes('selam')) || companies[0];
    const goldenComp = companies.find(c => c.company_name.toLowerCase().includes('golden')) || companies[0];
    const felegeComp = companies.find(c => c.company_name.toLowerCase().includes('felege')) || companies[0];

    // 2. Ensure enough buses exist
    const busesData = [
      { plate: 'ET-3-01234', type: 'Luxury Coach', cap: 49, comp: selamComp.id },
      { plate: 'ET-2-05678', type: 'Standard Minibus', cap: 30, comp: goldenComp.id },
      { plate: 'ET-3-09876', type: 'Luxury Coach', cap: 49, comp: felegeComp.id },
      { plate: 'ET-3-11111', type: 'Luxury Coach', cap: 49, comp: selamComp.id },
      { plate: 'ET-3-22222', type: 'Luxury Coach', cap: 49, comp: goldenComp.id },
      { plate: 'ET-3-33333', type: 'Standard Coach', cap: 45, comp: selamComp.id },
    ];

    const busMap = {};
    for (const b of busesData) {
      const existing = await client.query('SELECT id FROM buses WHERE plate_number = $1', [b.plate]);
      if (existing.rows.length > 0) {
        busMap[b.plate] = existing.rows[0].id;
      } else {
        const ins = await client.query(
          'INSERT INTO buses (plate_number, bus_type, capacity, company_id, status) VALUES ($1, $2, $3, $4, $5) RETURNING id',
          [b.plate, b.type, b.cap, b.comp, 'ACTIVE']
        );
        busMap[b.plate] = ins.rows[0].id;
      }
    }

    // 3. Ensure drivers exist
    const driversRes = await client.query('SELECT id, company_id FROM drivers');
    const driverIds = driversRes.rows.map(d => d.id);
    if (driverIds.length === 0) throw new Error('No drivers found in database');

    // 4. Seed each popular route, schedule, and trip
    const today = new Date().toISOString().split('T')[0];
    const createdTrips = [];

    for (let i = 0; i < POPULAR_ROUTES.length; i++) {
      const pr = POPULAR_ROUTES[i];
      const busPlate = busesData[i % busesData.length].plate;
      const busId = busMap[busPlate];
      const driverId = driverIds[i % driverIds.length];

      // Route
      let routeId;
      const existingRoute = await client.query(
        'SELECT id FROM routes WHERE origin ILIKE $1 AND destination ILIKE $2',
        [pr.origin, pr.destination]
      );

      if (existingRoute.rows.length > 0) {
        routeId = existingRoute.rows[0].id;
        await client.query(
          'UPDATE routes SET distance = $1, estimated_duration = $2, status = $3 WHERE id = $4',
          [pr.distance, pr.estimated_duration, 'ACTIVE', routeId]
        );
      } else {
        const rIns = await client.query(
          'INSERT INTO routes (origin, destination, distance, estimated_duration, status) VALUES ($1, $2, $3, $4, $5) RETURNING id',
          [pr.origin, pr.destination, pr.distance, pr.estimated_duration, 'ACTIVE']
        );
        routeId = rIns.rows[0].id;
      }

      // Schedule
      let scheduleId;
      const existingSched = await client.query(
        'SELECT id FROM schedules WHERE route_id = $1 AND departure_time = $2',
        [routeId, pr.dep]
      );

      if (existingSched.rows.length > 0) {
        scheduleId = existingSched.rows[0].id;
        await client.query(
          'UPDATE schedules SET price = $1, arrival_time = $2, status = $3 WHERE id = $4',
          [pr.price, pr.arr, 'ACTIVE', scheduleId]
        );
      } else {
        const sIns = await client.query(
          'INSERT INTO schedules (route_id, departure_time, arrival_time, price, days_of_week, status) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
          [routeId, pr.dep, pr.arr, pr.price, 'DAILY', 'ACTIVE']
        );
        scheduleId = sIns.rows[0].id;
      }

      // Trip for today
      let tripId;
      const existingTrip = await client.query(
        'SELECT id FROM trips WHERE schedule_id = $1 AND trip_date = $2',
        [scheduleId, today]
      );

      const status = i === 0 ? 'EN_ROUTE' : 'SCHEDULED'; // Hawassa is EN_ROUTE with live coordinates
      const currentLat = i === 0 ? 8.250000 : null;
      const currentLng = i === 0 ? 38.880000 : null;

      if (existingTrip.rows.length > 0) {
        tripId = existingTrip.rows[0].id;
        await client.query(
          'UPDATE trips SET bus_id = $1, driver_id = $2, trip_status = $3, current_latitude = $4, current_longitude = $5 WHERE id = $6',
          [busId, driverId, status, currentLat, currentLng, tripId]
        );
      } else {
        const tIns = await client.query(
          'INSERT INTO trips (schedule_id, bus_id, driver_id, trip_date, trip_status, current_latitude, current_longitude) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
          [scheduleId, busId, driverId, today, status, currentLat, currentLng]
        );
        tripId = tIns.rows[0].id;
      }

      createdTrips.push({ route: `${pr.origin} -> ${pr.destination}`, price: pr.price, tripId, status });
    }

    // 5. Ensure passenger Eyosyas has a confirmed booking on the Hawassa EN_ROUTE trip
    const passengerRes = await client.query(
      "SELECT p.id as passenger_id, u.id as user_id FROM passengers p JOIN users u ON p.user_id = u.id WHERE u.email = 'eyosyasyoseph@gmail.com'"
    );

    if (passengerRes.rows.length > 0) {
      const passengerId = passengerRes.rows[0].passenger_id;
      const hawassaTripId = createdTrips[0].tripId;

      const existingBooking = await client.query(
        'SELECT id FROM bookings WHERE passenger_id = $1 AND trip_id = $2',
        [passengerId, hawassaTripId]
      );

      if (existingBooking.rows.length === 0) {
        const bIns = await client.query(`
          INSERT INTO bookings (passenger_id, trip_id, seat_number, total_price, booking_status, booking_reference)
          VALUES ($1, $2, 12, 350.00, 'CONFIRMED', 'TG-2026-HAWASSA12')
          RETURNING id
        `, [passengerId, hawassaTripId]);

        await client.query(`
          INSERT INTO booking_seats (booking_id, trip_id, seat_number)
          VALUES ($1, $2, 12)
        `, [bIns.rows[0].id, hawassaTripId]);

        await client.query(`
          INSERT INTO tickets (booking_id, ticket_number, qr_code, status)
          VALUES ($1, 'TG-2026-HW1234', 'hawassa-live-qr-hash-12', 'ACTIVE')
        `, [bIns.rows[0].id]);

        console.log(`Created confirmed booking & ticket for Eyosyas on trip ${hawassaTripId}`);
      }
    }

    await client.query('COMMIT');
    console.log('Successfully seeded popular routes, schedules, and live trips:');
    console.table(createdTrips);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error during seeding:', err);
    throw err;
  } finally {
    client.release();
    process.exit(0);
  }
}

seed();
