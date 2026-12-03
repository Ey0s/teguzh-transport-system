import { useCallback, useEffect, useState } from 'react';
import { Activity, BarChart3, CalendarDays, Database, Sparkles, TrendingUp } from 'lucide-react';

function localDateValue(date) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
}

function getRange(days) {
  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - days + 1);
  return { from: localDateValue(from), to: localDateValue(to) };
}

function formatCurrency(value) {
  return `${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })} ETB`;
}

function compactCurrency(value) {
  const amount = Number(value || 0);
  if (amount >= 1000000) return `${(amount / 1000000).toFixed(1)}m`;
  if (amount >= 1000) return `${(amount / 1000).toFixed(0)}k`;
  return amount.toFixed(0);
}

function monthLabel(value) {
  const date = new Date(`${value}-01T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
}

function RevenueTrend({ rows = [] }) {
  if (!rows.length) return <ChartEmpty message="No monthly records in this period." />;
  const width = 680;
  const height = 250;
  const left = 54;
  const right = 18;
  const top = 18;
  const bottom = 40;
  const chartWidth = width - left - right;
  const chartHeight = height - top - bottom;
  const values = rows.map((row) => Number(row.revenue) || 0);
  const max = Math.max(...values, 1);
  const points = values.map((value, index) => {
    const x = rows.length === 1 ? left + chartWidth / 2 : left + (index * chartWidth) / (rows.length - 1);
    const y = top + chartHeight - (value / max) * chartHeight;
    return { x, y, value, month: rows[index].month };
  });
  const line = points.map((point) => `${point.x},${point.y}`).join(' ');
  const area = `${left},${top + chartHeight} ${line} ${left + chartWidth},${top + chartHeight}`;
  const labelStep = Math.max(1, Math.ceil(rows.length / 6));

  return <div className="ai-chart-scroll">
    <svg className="ai-line-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Monthly revenue trend in Ethiopian birr">
      <defs><linearGradient id="ai-revenue-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#0d9888" stopOpacity=".22" /><stop offset="100%" stopColor="#0d9888" stopOpacity="0" /></linearGradient></defs>
      {[0, 1, 2, 3].map((step) => {
        const y = top + (chartHeight * step) / 3;
        const label = compactCurrency(max * (1 - step / 3));
        return <g key={step}>
          <line x1={left} x2={width - right} y1={y} y2={y} className="ai-chart-gridline" />
          <text x={left - 9} y={y + 4} textAnchor="end" className="ai-chart-tick">{label}</text>
        </g>;
      })}
      <polygon points={area} fill="url(#ai-revenue-fill)" />
      {points.length > 1 && <polyline points={line} className="ai-chart-line" />}
      {points.map((point) => <circle key={point.month} cx={point.x} cy={point.y} r="4" className="ai-chart-dot">
        <title>{`${monthLabel(point.month)}: ${formatCurrency(point.value)}`}</title>
      </circle>)}
      {points.filter((_, index) => index % labelStep === 0 || index === points.length - 1).map((point) =>
        <text key={`label-${point.month}`} x={point.x} y={height - 13} textAnchor="middle" className="ai-chart-tick">{monthLabel(point.month)}</text>
      )}
    </svg>
  </div>;
}

function ActivityTrend({ rows = [] }) {
  if (!rows.length) return <ChartEmpty message="No trip or booking activity to chart." />;
  const width = 560;
  const height = 250;
  const left = 35;
  const right = 16;
  const top = 20;
  const bottom = 42;
  const chartHeight = height - top - bottom;
  const max = Math.max(...rows.flatMap((row) => [Number(row.trips) || 0, Number(row.bookings) || 0]), 1);
  const groupWidth = (width - left - right) / rows.length;
  const barWidth = Math.min(15, groupWidth * 0.26);
  const labelStep = Math.max(1, Math.ceil(rows.length / 6));

  return <div className="ai-chart-scroll">
    <svg className="ai-activity-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Monthly trips and bookings">
      {[0, 1, 2, 3].map((step) => {
        const y = top + (chartHeight * step) / 3;
        return <g key={step}>
          <line x1={left} x2={width - right} y1={y} y2={y} className="ai-chart-gridline" />
          <text x={left - 8} y={y + 4} textAnchor="end" className="ai-chart-tick">{Math.round(max * (1 - step / 3))}</text>
        </g>;
      })}
      {rows.map((row, index) => {
        const center = left + index * groupWidth + groupWidth / 2;
        const trips = Number(row.trips) || 0;
        const bookings = Number(row.bookings) || 0;
        const tripHeight = (trips / max) * chartHeight;
        const bookingHeight = (bookings / max) * chartHeight;
        return <g key={row.month}>
          <rect x={center - barWidth - 2} y={top + chartHeight - tripHeight} width={barWidth} height={tripHeight} rx="4" className="ai-bar-trips">
            <title>{`${monthLabel(row.month)} trips: ${trips}`}</title>
          </rect>
          <rect x={center + 2} y={top + chartHeight - bookingHeight} width={barWidth} height={bookingHeight} rx="4" className="ai-bar-bookings">
            <title>{`${monthLabel(row.month)} bookings: ${bookings}`}</title>
          </rect>
          {(index % labelStep === 0 || index === rows.length - 1) && <text x={center} y={height - 13} textAnchor="middle" className="ai-chart-tick">{monthLabel(row.month)}</text>}
        </g>;
      })}
    </svg>
  </div>;
}

function RoutePerformance({ rows = [] }) {
  const routes = rows.slice(0, 8);
  if (!routes.length) return <ChartEmpty message="No route performance data for this period." />;
  const maxRevenue = Math.max(...routes.map((route) => Number(route.revenue) || 0), 1);

  return <div className="ai-route-bars">
    {routes.map((route) => {
      const revenue = Number(route.revenue) || 0;
      const width = Math.max(revenue > 0 ? 3 : 0, (revenue / maxRevenue) * 100);
      return <div className="ai-route-bar-row" key={`${route.origin}-${route.destination}`}>
        <div className="ai-route-label"><strong>{route.origin} <span>to</span> {route.destination}</strong><small>{Number(route.bookings || 0).toLocaleString()} bookings</small></div>
        <div className="ai-route-track"><span style={{ width: `${width}%` }} /></div>
        <strong className="ai-route-value">{formatCurrency(revenue)}</strong>
      </div>;
    })}
  </div>;
}

const STATUS_COLORS = ['#087f75', '#e7a443', '#7b8ca8', '#d76c5b', '#8476c3', '#5b9cbb'];

function BookingStatus({ rows = [] }) {
  const total = rows.reduce((sum, item) => sum + (Number(item.count) || 0), 0);
  if (!total) return <ChartEmpty message="No bookings in this period." />;
  const radius = 47;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const segments = rows.map((row, index) => {
    const count = Number(row.count) || 0;
    const length = (count / total) * circumference;
    const segment = { ...row, count, length, offset, color: STATUS_COLORS[index % STATUS_COLORS.length] };
    offset += length;
    return segment;
  });

  return <div className="ai-status-chart">
    <svg viewBox="0 0 140 140" role="img" aria-label={`Booking status distribution, ${total} bookings`}>
      <circle cx="70" cy="70" r={radius} className="ai-donut-track" />
      {segments.map((segment) => <circle key={segment.status} cx="70" cy="70" r={radius} fill="none" stroke={segment.color} strokeWidth="15" strokeDasharray={`${segment.length} ${circumference - segment.length}`} strokeDashoffset={-segment.offset} transform="rotate(-90 70 70)">
        <title>{`${segment.status}: ${segment.count}`}</title>
      </circle>)}
      <text x="70" y="67" textAnchor="middle" className="ai-donut-total">{total.toLocaleString()}</text>
      <text x="70" y="85" textAnchor="middle" className="ai-donut-caption">bookings</text>
    </svg>
    <div className="ai-status-legend">{segments.map((segment) => <div key={segment.status}>
      <span style={{ backgroundColor: segment.color }} />
      <small>{segment.status.replaceAll('_', ' ')}</small>
      <strong>{segment.count.toLocaleString()}</strong>
    </div>)}</div>
  </div>;
}

function ChartEmpty({ message }) {
  return <div className="ai-chart-empty"><BarChart3 size={22} /><span>{message}</span></div>;
}

export function OverviewCharts({ report, loading, error }) {
  if (loading || error || !report) {
    const title = loading ? 'Loading charts' : error ? 'Charts unavailable' : 'No report data';
    const copy = loading
      ? 'Fetching operational aggregates from the database.'
      : error || 'The database did not return operational metrics for this period.';
    return <section className="admin-panel overview-chart-notice">
      <p className="eyebrow">Platform trends</p><h3>{title}</h3><p>{copy}</p>
    </section>;
  }

  return <div className="ai-charts-grid overview-charts">
    <section className="admin-panel ai-chart-panel">
      <div className="ai-section-heading"><div><p className="eyebrow">Revenue</p><h3>Monthly revenue</h3></div><span className="ai-chart-unit">ETB</span></div>
      <RevenueTrend rows={report.monthly_trend} />
    </section>
    <section className="admin-panel ai-chart-panel">
      <div className="ai-section-heading"><div><p className="eyebrow">Bookings</p><h3>Booking status</h3></div></div>
      <BookingStatus rows={report.booking_status} />
    </section>
    <section className="admin-panel ai-chart-panel">
      <div className="ai-section-heading"><div><p className="eyebrow">By route</p><h3>Revenue leaders</h3></div></div>
      <RoutePerformance rows={report.by_route} />
    </section>
    <section className="admin-panel ai-chart-panel">
      <div className="ai-section-heading"><div><p className="eyebrow">Activity</p><h3>Trips and bookings</h3></div><div className="ai-chart-legend"><span className="trips" />Trips<span className="bookings" />Bookings</div></div>
      <ActivityTrend rows={report.monthly_trend} />
    </section>
  </div>;
}

function InsightBlocks({ text }) {
  if (!text) return <p className="muted">No narrative was returned for this report.</p>;
  const paragraphs = text.split(/\n{2,}|\n(?=(?:FACT|ANALYSIS|RECOMMENDATION):)/).map((part) => part.trim()).filter(Boolean);

  return <div className="ai-insight-blocks">{paragraphs.map((paragraph, index) => {
    const match = paragraph.match(/^(FACT|ANALYSIS|RECOMMENDATION):\s*/i);
    const label = match?.[1]?.toLowerCase() || 'analysis';
    const body = match ? paragraph.slice(match[0].length) : paragraph;
    return <article className={`ai-insight-block ${label}`} key={`${label}-${index}`}>
      <span>{label}</span>
      <p>{body}</p>
    </article>;
  })}</div>;
}

function Metric({ icon: Icon, label, value, detail }) {
  return <article className="ai-metric">
    <span className="ai-metric-icon"><Icon size={17} /></span>
    <small>{label}</small>
    <strong>{value}</strong>
    {detail && <span className="ai-metric-detail">{detail}</span>}
  </article>;
}

export function AIReport({ api }) {
  const [range, setRange] = useState(() => getRange(365));
  const [preset, setPreset] = useState('365');
  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState('');
  const [healthLoading, setHealthLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const checkHealth = useCallback(async () => {
    setHealthLoading(true);
    setHealthError('');
    try {
      const payload = await api('/ai/health');
      setHealth(payload.data);
    } catch (reason) {
      setHealthError(reason.message);
    } finally {
      setHealthLoading(false);
    }
  }, [api]);

  useEffect(() => { checkHealth(); }, [checkHealth]);

  function choosePreset(days) {
    setRange(getRange(days));
    setPreset(String(days));
  }

  async function generate(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const payload = await api('/ai/operational-report', {
        method: 'POST',
        body: JSON.stringify({ from: range.from, to: range.to }),
      });
      setResult(payload.data);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setLoading(false);
    }
  }

  const summary = result?.summary || {};
  const hasData = Boolean(result);
  const geminiReady = result ? result.gemini_available : health?.gemini_ready;

  return <div className="ai-report">
    <header className="ai-report-hero">
      <div>
        <p className="eyebrow"><Sparkles size={13} /> AI business intelligence</p>
        <h2>Make better decisions with your data.</h2>
        <p>Gemini analyzes real booking, revenue, route, and trip aggregates from the database, scoped to your account.</p>
      </div>
      <span className={`ai-connection ${geminiReady ? 'connected' : ''}`}>
        <span className="ai-connection-dot" />
        {healthLoading ? 'Checking AI status…' : healthError ? 'AI status check failed' : geminiReady ? 'Gemini connected' : 'Structured insights available'}
      </span>
    </header>
    {healthError && <div className="ai-status-error" role="status">
      <strong>Could not reach the AI health endpoint:</strong> {healthError}
      <span>The /health endpoint is unauthenticated. Confirm teguaz-TS can reach the module at AI_MODULE_URL (127.0.0.1:8001 when both run on this computer), then restart teguaz-TS after changing its configuration.</span>
      <button type="button" className="small-action" onClick={checkHealth} disabled={healthLoading}>Retry status check</button>
    </div>}
    {hasData && result.ai_error && <div className="admin-notice" role="status">
      {result.ai_error} The report uses verified database metrics and structured analysis instead.
    </div>}
    {!healthError && !healthLoading && health && <div className="ai-health-details">
      <span>AI module {health.status === 'success' ? 'online' : health.status || 'reachable'}</span>
      <span>Forecast models {health.models_ready ? 'ready' : 'not trained'}</span>
      <span>Gemini {health.gemini_ready ? 'configured' : 'not configured'}</span>
    </div>}

    <form className="ai-report-controls" onSubmit={generate}>
      <div className="ai-period-presets" role="group" aria-label="Report period">
        <button type="button" className={preset === '30' ? 'selected' : ''} onClick={() => choosePreset(30)}>30 days</button>
        <button type="button" className={preset === '90' ? 'selected' : ''} onClick={() => choosePreset(90)}>90 days</button>
        <button type="button" className={preset === '365' ? 'selected' : ''} onClick={() => choosePreset(365)}>12 months</button>
      </div>
      <label className="admin-field"><span>From</span><input type="date" value={range.from} max={range.to} onChange={(event) => { setRange({ ...range, from: event.target.value }); setPreset('custom'); }} required /></label>
      <label className="admin-field"><span>To</span><input type="date" value={range.to} min={range.from} max={localDateValue(new Date())} onChange={(event) => { setRange({ ...range, to: event.target.value }); setPreset('custom'); }} required /></label>
      <button className="admin-primary ai-generate" disabled={loading}>
        <Sparkles size={16} /> {loading ? 'Analyzing database…' : 'Generate report'}
      </button>
    </form>

    {error && <div className="admin-notice"><Activity size={17} />{error}</div>}

    {!hasData && !loading && !error && <section className="admin-panel ai-report-empty">
      <span><Database size={22} /></span>
      <h3>Your operational data, analyzed</h3>
      <p>Choose a reporting period and generate a database-backed summary with route, booking, and revenue charts.</p>
      <small><CalendarDays size={14} /> Data access follows your administrator permissions.</small>
    </section>}

    {loading && !hasData && <section className="admin-panel ai-report-empty loading">
      <span><Sparkles size={22} /></span>
      <h3>Building your report</h3>
      <p>Loading scoped database metrics and preparing the Gemini analysis…</p>
    </section>}

    {hasData && <>
      <div className="ai-report-meta">
        <span><Database size={14} /> Live database report</span>
        <span>{result.period?.from || range.from} — {result.period?.to || range.to}</span>
        <span className={`status ${result.gemini_available ? '' : 'pending'}`}>{result.gemini_available ? 'Gemini generated' : 'Structured analysis'}</span>
      </div>

      <div className="ai-metrics-grid">
        <Metric icon={Activity} label="Trips" value={Number(summary.trips || 0).toLocaleString()} detail={`${Number(summary.completed_trips || 0).toLocaleString()} completed`} />
        <Metric icon={CalendarDays} label="Bookings" value={Number(summary.bookings || 0).toLocaleString()} detail={`${Number(summary.seats_sold || 0).toLocaleString()} seats sold`} />
        <Metric icon={TrendingUp} label="Occupancy" value={summary.occupancy_pct == null ? '—' : `${Number(summary.occupancy_pct).toFixed(1)}%`} detail={`${Number(summary.total_capacity || 0).toLocaleString()} seats capacity`} />
        <Metric icon={Database} label="Paid revenue" value={formatCurrency(summary.revenue)} detail={`${Number(summary.cancelled_trips || 0).toLocaleString()} cancelled trips`} />
      </div>

      <section className="admin-panel ai-narrative-panel">
        <div className="ai-section-heading">
          <div><p className="eyebrow">Gemini briefing</p><h3>What the data says</h3></div>
          <span className={`ai-model-badge ${result.gemini_available ? 'active' : ''}`}><Sparkles size={14} />{result.source === 'gemini' ? 'Gemini' : 'Data-backed fallback'}</span>
        </div>
        <InsightBlocks text={result.insight} />
      </section>

      <div className="ai-charts-grid">
        <section className="admin-panel ai-chart-panel ai-chart-wide">
          <div className="ai-section-heading"><div><p className="eyebrow">Revenue</p><h3>Monthly revenue trend</h3></div><span className="ai-chart-unit">ETB</span></div>
          <RevenueTrend rows={result.monthly_trend} />
        </section>
        <section className="admin-panel ai-chart-panel">
          <div className="ai-section-heading"><div><p className="eyebrow">Bookings</p><h3>Booking status</h3></div></div>
          <BookingStatus rows={result.booking_status} />
        </section>
        <section className="admin-panel ai-chart-panel">
          <div className="ai-section-heading"><div><p className="eyebrow">By route</p><h3>Revenue leaders</h3></div></div>
          <RoutePerformance rows={result.by_route} />
        </section>
        <section className="admin-panel ai-chart-panel ai-chart-wide">
          <div className="ai-section-heading"><div><p className="eyebrow">Activity</p><h3>Trips and bookings</h3></div><div className="ai-chart-legend"><span className="trips" />Trips<span className="bookings" />Bookings</div></div>
          <ActivityTrend rows={result.monthly_trend} />
        </section>
      </div>

      <p className="ai-report-footnote">Aggregated database metrics only. Generated {result.generated_at ? new Date(result.generated_at).toLocaleString() : 'just now'}.</p>
    </>}
  </div>;
}
