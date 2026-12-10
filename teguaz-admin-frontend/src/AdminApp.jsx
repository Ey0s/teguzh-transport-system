import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowRight, Building2, BusFront, CalendarDays, CheckCircle2, ClipboardList, KeyRound, LifeBuoy, LogOut, Menu, Plus, QrCode, Route, ShieldCheck, Sparkles, UserPlus, Users } from 'lucide-react';
import { AIReport, OverviewCharts } from './AIReport.jsx';
import { countOpenSupportCases, SupportInbox } from './SupportInbox.jsx';
import { Tracking } from './Tracking.jsx';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';
const TOKEN_KEY = 'teguaz_admin_token';
const USER_KEY = 'teguaz_admin_user';

async function api(path, options = {}, dispatchAuthExpired = true) {
  const token = sessionStorage.getItem(TOKEN_KEY);
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
  });
  const payload = await response.json().catch(() => ({}));
  if (response.status === 401 && dispatchAuthExpired) window.dispatchEvent(new Event('teguaz:auth-expired'));
  if (!response.ok) throw new Error(payload.message || `Request failed (${response.status}).`);
  return payload;
}
function Notice({ notice }) { return notice?.message ? <div className={`admin-notice ${notice.success ? 'success' : ''}`}><CheckCircle2 size={17} />{notice.message}</div> : null; }
function Field({ label, ...props }) { return <label className="admin-field"><span>{label}</span><input {...props} /></label>; }
function SelectField({ label, children, ...props }) { return <label className="admin-field"><span>{label}</span><select {...props}>{children}</select></label>; }
function Panel({ eyebrow, title, copy }) { return <div className="panel-heading"><p className="eyebrow">{eyebrow}</p><h2>{title}</h2><p>{copy}</p></div>; }
function fmtDate(value) { return value ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '--'; }
function money(value) { return `${Number(value || 0).toLocaleString()} ETB`; }
function today() { return new Date().toISOString().slice(0, 10); }
function imageToDataUrl(file) { return new Promise((resolve, reject) => { if (!file || !file.type.startsWith('image/')) { reject(new Error('Choose a valid image file.')); return; } if (file.size > 8 * 1024 * 1024) { reject(new Error('Business license image must be 8 MB or smaller.')); return; } const reader = new FileReader(); reader.onload = () => { const image = new Image(); image.onload = () => { const scale = Math.min(1, 1600 / Math.max(image.width, image.height)); const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale)); canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height); resolve(canvas.toDataURL('image/jpeg', 0.78)); }; image.onerror = () => reject(new Error('The selected image could not be read.')); image.src = reader.result; }; reader.onerror = () => reject(new Error('The selected image could not be read.')); reader.readAsDataURL(file); }); }

function Login({ onLogin }) { const [form, setForm] = useState({ email: '', password: '' }); const [notice, setNotice] = useState(null); const [loading, setLoading] = useState(false); async function submit(event) { event.preventDefault(); setLoading(true); try { const payload = await api('/auth/login', { method: 'POST', headers: { Authorization: '' }, body: JSON.stringify(form) }); if (!['SUPER_ADMIN', 'ADMIN', 'COMPANY_ADMIN'].includes(payload.data.user.role)) throw new Error('This portal is for administrators only.'); sessionStorage.setItem(TOKEN_KEY, payload.data.token); sessionStorage.setItem(USER_KEY, JSON.stringify(payload.data.user)); onLogin(payload.data.user); } catch (error) { setNotice({ message: error.message }); } finally { setLoading(false); } } return <main className="login-page"><section className="login-art"><div className="admin-brand"><BusFront size={21} /> TEGUZH / OPERATIONS</div><div><p className="eyebrow">Structured operations</p><h1>Run the network<br /><em>with clarity.</em></h1><p>Governance and company operations in separate, focused tabs.</p></div></section><section className="login-panel"><div className="login-card"><div className="login-icon"><ShieldCheck size={24} /></div><p className="eyebrow">Admin portal</p><h2>Sign in to continue</h2><p className="muted">Use your administrator credentials.</p><form className="admin-form" onSubmit={submit}><Field label="Email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required /><Field label="Password" type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required /><Notice notice={notice} /><button className="admin-primary" disabled={loading}>{loading ? 'Signing in...' : <>Open portal <ArrowRight size={17} /></>}</button></form></div></section></main>; }

export function AdminApp() {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(USER_KEY)); } catch { return null; }
  });
  const [checking, setChecking] = useState(Boolean(sessionStorage.getItem(TOKEN_KEY)) && !user);
  const logout = () => { sessionStorage.clear(); setUser(null); };
  const updateUser = (nextUser, token) => {
    sessionStorage.setItem(TOKEN_KEY, token);
    sessionStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setUser(nextUser);
  };

  useEffect(() => {
    if (checking) api('/auth/me').then((payload) => setUser(payload.data.user))
      .catch(() => sessionStorage.clear()).finally(() => setChecking(false));
  }, [checking]);
  useEffect(() => {
    window.addEventListener('teguaz:auth-expired', logout);
    return () => window.removeEventListener('teguaz:auth-expired', logout);
  }, []);

  if (checking) return <div className="admin-loading">Loading admin portal...</div>;
  if (!user) return <Login onLogin={setUser} />;
  if (user.force_password_change) {
    return <ChangePassword user={user} forced onLogout={logout} onComplete={updateUser} />;
  }
  return user.role === 'SUPER_ADMIN'
    ? <SuperAdmin user={user} onLogout={logout} onUserUpdate={updateUser} />
    : <OperationsAdmin user={user} onLogout={logout} onUserUpdate={updateUser} />;
}

function ChangePassword({ user, forced = false, onLogout, onComplete }) {
  const [form, setForm] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (form.new_password.length < 12) {
      setNotice({ message: 'Choose a password with at least 12 characters.' });
      return;
    }
    if (form.new_password !== form.confirm_password) {
      setNotice({ message: 'The new passwords do not match.' });
      return;
    }

    setLoading(true);
    try {
      const payload = await api('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: form.current_password,
          new_password: form.new_password,
        }),
      }, false);
      onComplete({ ...user, force_password_change: false }, payload.data.token);
      setForm({ current_password: '', new_password: '', confirm_password: '' });
      setNotice({ message: 'Password changed successfully.', success: true });
    } catch (error) {
      setNotice({ message: error.message });
    } finally {
      setLoading(false);
    }
  }

  const formContent = <form className="admin-form" onSubmit={submit}>
    <Field label="Current password" type="password" autoComplete="current-password" value={form.current_password} onChange={(event) => setForm({ ...form, current_password: event.target.value })} required />
    <Field label="New password" type="password" autoComplete="new-password" minLength="12" value={form.new_password} onChange={(event) => setForm({ ...form, new_password: event.target.value })} required />
    <Field label="Confirm new password" type="password" autoComplete="new-password" minLength="12" value={form.confirm_password} onChange={(event) => setForm({ ...form, confirm_password: event.target.value })} required />
    <Notice notice={notice} />
    <button className="admin-primary" disabled={loading}>{loading ? 'Updating password...' : 'Change password'}</button>
  </form>;

  if (forced) {
    return <main className="login-page">
      <section className="login-art">
        <div className="admin-brand"><BusFront size={21} /> TEGUZH / OPERATIONS</div>
        <div><p className="eyebrow">Account security</p><h1>Secure your<br /><em>account.</em></h1><p>Change your initial password before continuing to the admin portal.</p></div>
      </section>
      <section className="login-panel">
        <div className="login-card">
          <div className="login-icon"><KeyRound size={24} /></div>
          <p className="eyebrow">Password update required</p>
          <h2>Choose a new password</h2>
          <p className="muted">Use at least 12 characters. Your current password is needed to verify your account.</p>
          {formContent}
          <button type="button" className="small-action" onClick={onLogout}>Sign out</button>
        </div>
      </section>
    </main>;
  }

  return <section className="admin-panel narrow-panel">
    <Panel eyebrow="Account security" title="Change password" copy="Use your current password and choose a unique password with at least 12 characters." />
    {formContent}
  </section>;
}

function Shell({ user, tabs, active, setActive, notice, children, onLogout }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  return <main className="console">
    <button className={`sidebar-scrim ${menuOpen ? 'visible' : ''}`} onClick={closeMenu} aria-label="Close navigation" tabIndex={menuOpen ? 0 : -1} />
    <aside className={`admin-sidebar ${menuOpen ? 'open' : ''}`}>
      <div className="admin-brand dark"><BusFront size={20} /> TEGUZH</div>
      <p className="console-label">{user.role === 'SUPER_ADMIN' ? 'Platform governance' : 'Company operations'}</p>
      <nav className="tab-nav">{tabs.map(([id, Icon, label, badgeCount]) => <button key={id} className={active === id ? 'active' : ''} aria-label={badgeCount ? `${label}, ${badgeCount} active cases` : label} onClick={() => { setActive(id); closeMenu(); }}><Icon size={18} /><span>{label}</span>{badgeCount > 0 && <span className="nav-badge" aria-hidden="true">{badgeCount > 99 ? '99+' : badgeCount}</span>}</button>)}</nav>
      <div className="admin-sidebar-bottom">
        <div className="admin-user"><div className="admin-avatar">{user.full_name?.split(' ').map((part) => part[0]).slice(0, 2).join('')}</div><div><strong>{user.full_name}</strong><small>{user.role}</small></div></div>
        <button className="signout" onClick={onLogout}><LogOut size={16} /> Sign out</button>
      </div>
    </aside>
    <section className="admin-workspace">
      <header className="admin-topbar">
        <button className="admin-menu" onClick={() => setMenuOpen(true)} aria-label="Open navigation" aria-expanded={menuOpen}><Menu size={20} /></button>
        <div><p className="top-kicker">{user.role === 'SUPER_ADMIN' ? 'Platform control' : 'Company operations'}</p><h1>{tabs.find(([id]) => id === active)?.[2]}</h1></div>
        <span className="role-badge"><ShieldCheck size={14} /> {user.role}</span>
      </header>
      <div className="admin-content"><Notice notice={notice} />{children}</div>
    </section>
  </main>;
}

function SuperAdmin({ user, onLogout, onUserUpdate }) {
  const tabs = [['overview', Activity, 'Overview'], ['password', KeyRound, 'Change password'], ['companies', Building2, 'Companies & access'], ['staff', UserPlus, 'Staff'], ['tracking', MapPinIcon, 'Live tracking'], ['routes', Route, 'Routes'], ['schedules', CalendarDays, 'Schedules'], ['bookings', ClipboardList, 'Bookings'], ['scan', QrCode, 'Ticket scan'], ['analytics', Sparkles, 'System analytics'], ['ai-report', Sparkles, 'AI reports']];
  const [active, setActive] = useState('overview');
  const [notice, setNotice] = useState(null);
  const [companies, setCompanies] = useState([]);
  const [data, setData] = useState({ routes: [], schedules: [], trips: [], buses: [], drivers: [], staff: [], bookings: [] });
  const [loading, setLoading] = useState(false);
  const [companyForm, setCompanyForm] = useState({ company_name: '', email: '', phone: '', address: '', license_number: '', license_document: '' });
  const [adminForm, setAdminForm] = useState({ company_id: '', full_name: '', email: '', phone: '', password: '' });

  async function load() {
    const [companiesPayload, routes, schedules, trips] = await Promise.all([
      api('/companies'), api('/routes'), api('/schedules'), api('/trips'),
    ]);
    const nextCompanies = companiesPayload.data?.companies || [];
    const fleet = await Promise.all(nextCompanies.map(async (company) => {
      const query = `?company_id=${encodeURIComponent(company.id)}`;
      const [buses, drivers, staff] = await Promise.all([
        api(`/fleet/buses${query}`), api(`/fleet/drivers${query}`), api(`/fleet/staff${query}`),
      ]);
      return {
        buses: buses.data?.buses || [],
        drivers: drivers.data?.drivers || [],
        staff: staff.data?.staff || [],
      };
    }));
    setCompanies(nextCompanies);
    setData({
      routes: routes.data?.routes || [],
      schedules: schedules.data?.schedules || [],
      trips: trips.data?.trips || [],
      buses: fleet.flatMap((item) => item.buses),
      drivers: fleet.flatMap((item) => item.drivers),
      staff: fleet.flatMap((item) => item.staff),
      bookings: [],
    });
  }

  useEffect(() => { load().catch((error) => setNotice({ message: error.message })); }, []);

  async function action(path, body, message, method = 'POST') {
    setLoading(true);
    try {
      const payload = await api(path, { method, body: JSON.stringify(body) });
      setNotice({ message, success: true });
      await load();
      return payload;
    } catch (error) {
      setNotice({ message: error.message });
      return null;
    } finally {
      setLoading(false);
    }
  }

  const content = {
    overview: <Overview data={data} companies={companies} api={api} />,
    companies: <Companies companies={companies} form={companyForm} setForm={setCompanyForm} admin={adminForm} setAdmin={setAdminForm} action={action} loading={loading} />,
    staff: <Staff staff={data.staff} action={action} loading={loading} companies={companies} superAdmin />,
    tracking: <Tracking />,
    routes: <Routes data={data} readOnly />,
    schedules: <Schedules data={data} readOnly />,
    bookings: <Bookings bookings={data.bookings} companies={companies} superAdmin />,
    scan: <Scanner />,
    analytics: <Reports />,
    'ai-report': <AIReport api={api} />,
    password: <ChangePassword user={user} onComplete={onUserUpdate} />,
  }[active];
  return <Shell user={user} tabs={tabs} active={active} setActive={setActive} notice={notice} onLogout={onLogout}>{content}</Shell>;
}

function OperationsAdmin({ user, onLogout, onUserUpdate }) {
  const companyAdmin = user.role === 'COMPANY_ADMIN';
  const [supportCount, setSupportCount] = useState(0);
  const tabs = companyAdmin
    ? [['overview', Activity, 'Company overview'], ['password', KeyRound, 'Change password'], ['fleet', BusFront, 'Fleet'], ['staff', UserPlus, 'Staff'], ['support', LifeBuoy, 'Support inbox', supportCount], ['routes', Route, 'Company routes'], ['schedules', CalendarDays, 'Route schedules'], ['trips', BusFront, 'Trip dispatch'], ['tracking', MapPinIcon, 'Live tracking'], ['bookings', ClipboardList, 'Bookings'], ['scan', QrCode, 'Ticket scan'], ['analytics', Sparkles, 'Company reports'], ['insights', Sparkles, 'AI insights'], ['ai-report', Sparkles, 'AI reports']]
    : [['overview', Activity, 'System overview'], ['password', KeyRound, 'Change password'], ['routes', Route, 'Routes'], ['schedules', CalendarDays, 'Schedules'], ['tracking', MapPinIcon, 'Live tracking'], ['bookings', ClipboardList, 'Bookings'], ['analytics', Sparkles, 'System analytics'], ['ai-report', Sparkles, 'AI reports']];
  const [active, setActive] = useState('overview');
  const [notice, setNotice] = useState(null);
  const [data, setData] = useState({ buses: [], drivers: [], staff: [], routes: [], schedules: [], trips: [], bookings: [] });
  const [loading, setLoading] = useState(false);
  const companyId = user.company_id || user.companyId;

  async function load() {
    if (companyAdmin && !companyId) throw new Error('Your account is not linked to a company. Ask a platform administrator to assign your company, then sign in again.');
    const query = companyAdmin ? `?company_id=${encodeURIComponent(companyId)}` : '';
    const requests = companyAdmin
      ? [api(`/fleet/buses${query}`), api(`/fleet/drivers${query}`), api(`/fleet/staff${query}`)]
      : [Promise.resolve({ data: { buses: [] } }), Promise.resolve({ data: { drivers: [] } }), Promise.resolve({ data: { staff: [] } })];
    const supportCountRequest = companyAdmin
      ? api('/support')
        .then((payload) => setSupportCount(countOpenSupportCases(payload.data?.requests || [])))
        .catch((error) => setNotice({ message: `Unable to load support notifications: ${error.message}` }))
      : Promise.resolve();
    const [buses, drivers, staff, routes, schedules, trips, bookings] = await Promise.all([
      ...requests, api('/routes'), api('/schedules'),
      companyAdmin ? api('/trips/operations') : api('/trips'), api(`/bookings${query}`),
    ]);
    setData({
      buses: buses.data?.buses || [], drivers: drivers.data?.drivers || [], staff: staff.data?.staff || [],
      routes: routes.data?.routes || [], schedules: schedules.data?.schedules || [],
      trips: trips.data?.trips || [], bookings: bookings.data?.bookings || [],
    });
    await supportCountRequest;
  }

  useEffect(() => { load().catch((error) => setNotice({ message: error.message })); }, []);

  async function action(path, body, message, method = 'POST') {
    setLoading(true);
    try {
      const payload = await api(path, { method, body: JSON.stringify(body) });
      setNotice({ message, success: true });
      await load();
      return payload;
    } catch (error) {
      setNotice({ message: error.message });
      return null;
    } finally {
      setLoading(false);
    }
  }

  const content = {
    overview: <Overview data={data} api={api} />,
    fleet: <Fleet data={data} action={action} loading={loading} />,
    staff: <Staff staff={data.staff} action={action} loading={loading} />,
    support: <SupportInbox api={api} onCountChange={setSupportCount} />,
    routes: <Routes data={data} action={action} loading={loading} />,
    schedules: <Schedules data={data} action={action} loading={loading} />,
    trips: <Dispatch data={data} action={action} loading={loading} />,
    tracking: <Tracking />,
    bookings: <Bookings bookings={data.bookings} />,
    scan: <Scanner />,
    analytics: <Reports />,
    ...(companyAdmin ? { insights: <AIInsights data={data} /> } : {}),
    'ai-report': <AIReport api={api} />,
    password: <ChangePassword user={user} onComplete={onUserUpdate} />,
  }[active];
  return <Shell user={user} tabs={tabs} active={active} setActive={setActive} notice={notice} onLogout={onLogout}>{content}</Shell>;
}

function reportDateRange() {
  const to = new Date();
  const from = new Date(to.getFullYear(), to.getMonth() - 11, 1);
  const format = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return { from: format(from), to: format(to) };
}

function Overview({ data = {}, companies = [], api }) {
  const [report, setReport] = useState(null);
  const [loadingReport, setLoadingReport] = useState(true);
  const [reportError, setReportError] = useState('');

  useEffect(() => {
    let active = true;
    const period = reportDateRange();
    api(`/analytics/operational-report?from=${period.from}&to=${period.to}`)
      .then((payload) => { if (active) setReport(payload.data); })
      .catch((error) => { if (active) setReportError(error.message); })
      .finally(() => { if (active) setLoadingReport(false); });
    return () => { active = false; };
  }, [api]);

  const summary = report?.summary || {};
  return <>
    <div className="welcome">
      <div><p className="eyebrow">Operations snapshot</p><h2>Keep the network moving.</h2><p>Platform performance and company operations, backed by live database metrics.</p></div>
      <Activity size={52} />
    </div>
    <div className="stat-grid">
      {companies.length > 0 && <Stat label="Companies" value={companies.length} />}
      <Stat label="Buses" value={data.buses?.length || 0} />
      <Stat label="Drivers" value={data.drivers?.length || 0} />
      <Stat label="Trips" value={loadingReport ? '…' : Number(summary.trips || 0).toLocaleString()} />
      <Stat label="Bookings" value={loadingReport ? '…' : Number(summary.bookings || 0).toLocaleString()} />
      <Stat label="Occupancy" value={loadingReport ? '…' : summary.occupancy_pct == null ? '—' : `${Number(summary.occupancy_pct).toFixed(1)}%`} />
      <Stat label="Paid revenue" value={loadingReport ? '…' : money(summary.revenue)} />
    </div>
    <OverviewCharts report={report} loading={loadingReport} error={reportError} />
  </>;
}
function Stat({ label, value }) { return <div className="stat-card"><span><Activity size={18} /></span><strong>{value}</strong><small>{label}</small></div>; }
function Companies({ companies, form, setForm, admin, setAdmin, action, loading }) {
  const companyAction = (company, status) => {
    const message = status === 'ACTIVE'
      ? company.status === 'PENDING' ? 'Company approved.' : 'Company access restored.'
      : 'Company suspended.';
    action(`/companies/${company.id}/status`, { status }, message, 'PATCH');
  };

  return <div className="admin-stack">
    <div className="split-layout">
      <section className="admin-panel">
        <Panel eyebrow="Governance" title="Company registry" copy="Review registrations and manage operator access." />
        {companies.map((company) => (
          <div className="data-row" key={company.id}>
            <div><strong>{company.company_name}</strong><small>{company.license_number} · {company.email}</small></div>
            <span className={`status ${company.status === 'PENDING' ? 'pending' : company.status === 'SUSPENDED' ? 'inactive' : ''}`}>{company.status}</span>
            {company.status === 'PENDING' && <button className="small-action" onClick={() => companyAction(company, 'ACTIVE')} disabled={loading}>Approve</button>}
            {company.status === 'ACTIVE' && <button className="small-action danger-action" onClick={() => companyAction(company, 'SUSPENDED')} disabled={loading}>Suspend</button>}
            {company.status === 'SUSPENDED' && <button className="small-action" onClick={() => companyAction(company, 'ACTIVE')} disabled={loading}>Reactivate</button>}
          </div>
        ))}
      </section>
      <section className="admin-panel">
        <Panel eyebrow="Tenant creation" title="Register company" copy="Create the company and attach its business-license image." />
        <form className="admin-form" onSubmit={(event) => { event.preventDefault(); action('/companies', form, 'Company registered. Approve it, then provision the admin account.'); }}>
          <Field label="Name" value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} required />
          <Field label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <Field label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
          <Field label="License number" value={form.license_number} onChange={(e) => setForm({ ...form, license_number: e.target.value })} required />
          <Field label="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <Field label="Business license image" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => imageToDataUrl(e.target.files[0]).then((license_document) => setForm({ ...form, license_document })).catch((error) => window.alert(error.message))} required />
          <button className="admin-primary" disabled={loading}><Plus size={16} /> Register company</button>
        </form>
      </section>
    </div>
    <section className="admin-panel">
      <Panel eyebrow="Access provisioning" title="Create company admin" copy="Set the login email and temporary password. Share them securely with the company administrator." />
      <form className="admin-form admin-form-wide" onSubmit={(event) => { event.preventDefault(); action('/fleet/staff', { ...admin, role: 'COMPANY_ADMIN' }, 'Company admin created. Share the entered email and temporary password securely.'); }}>
        <SelectField label="Company" value={admin.company_id} onChange={(e) => setAdmin({ ...admin, company_id: e.target.value })} required><option value="">Select company</option>{companies.map((company) => <option key={company.id} value={company.id}>{company.company_name}</option>)}</SelectField>
        <Field label="Full name" value={admin.full_name} onChange={(e) => setAdmin({ ...admin, full_name: e.target.value })} required />
        <Field label="Email" type="email" value={admin.email} onChange={(e) => setAdmin({ ...admin, email: e.target.value })} required />
        <Field label="Phone" value={admin.phone} onChange={(e) => setAdmin({ ...admin, phone: e.target.value })} required />
        <Field label="Temporary password" type="password" value={admin.password} onChange={(e) => setAdmin({ ...admin, password: e.target.value })} minLength="8" required />
        <button className="admin-primary" disabled={loading}><UserPlus size={16} /> Create admin</button>
      </form>
    </section>
  </div>;
}

function Fleet({ data, action, loading }) { const [tab, setTab] = useState('buses'); const [form, setForm] = useState({ plate_number: '', bus_type: '', capacity: '', manufacture_year: '' }); return <div className="split-layout"><section className="admin-panel"><div className="tab-row"><button className={tab === 'buses' ? 'selected' : ''} onClick={() => setTab('buses')}>Buses</button><button className={tab === 'drivers' ? 'selected' : ''} onClick={() => setTab('drivers')}>Drivers</button></div>{(tab === 'buses' ? data.buses : data.drivers).map((item) => <div className="data-row" key={item.id}><div><strong>{tab === 'buses' ? item.plate_number : item.full_name}</strong><small>{tab === 'buses' ? `${item.bus_type} · ${item.capacity} seats` : item.license_number}</small></div><span className="status active">{item.status}</span></div>)}</section><section className="admin-panel"><Panel eyebrow="Company fleet" title="Add bus" copy="Register a vehicle under your company." /><form className="admin-form" onSubmit={(event) => { event.preventDefault(); action('/fleet/buses', { ...form, capacity: Number(form.capacity), manufacture_year: form.manufacture_year ? Number(form.manufacture_year) : null }, 'Bus added.'); }}><Field label="Plate number" value={form.plate_number} onChange={(e) => setForm({ ...form, plate_number: e.target.value })} required /><Field label="Bus type" value={form.bus_type} onChange={(e) => setForm({ ...form, bus_type: e.target.value })} required /><Field label="Capacity" type="number" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} required /><Field label="Manufacture year" type="number" value={form.manufacture_year} onChange={(e) => setForm({ ...form, manufacture_year: e.target.value })} /><button className="admin-primary" disabled={loading}><Plus size={16} /> Add bus</button></form></section></div>; }
function Staff({ staff = [], action, loading, companies = [], superAdmin = false }) {
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', password: '', license_number: '', license_expiry: '' });
  const [inspector, setInspector] = useState({ company_id: '', full_name: '', email: '', phone: '', password: '' });
  const [resetting, setResetting] = useState(null);
  const [temporaryPassword, setTemporaryPassword] = useState('');

  async function resetPassword(event) {
    event.preventDefault();
    if (!temporaryPassword) return;
    const body = { new_password: temporaryPassword };
    if (superAdmin) body.company_id = resetting.company_id;
    const result = await action(`/fleet/staff/${resetting.id}/reset-password`, body, `${resetting.full_name}'s password was reset.`);
    if (result) { setResetting(null); setTemporaryPassword(''); }
  }

  return (
    <div className="admin-stack">
      <div className="split-layout">
        <section className="admin-panel">
          <Panel eyebrow="Company directory" title="Staff access" copy="Review staff accounts, suspend or reactivate access, and reset temporary passwords." />
          <div className="data-list">
            {staff.length ? staff.map((member) => (
              <div className="data-row staff-data-row" key={member.id}>
                <div>
                  <strong>{member.full_name}</strong>
                  <small>{member.role?.replace('_', ' ')}</small>
                  {superAdmin && <small>{companies.find((company) => company.id === member.company_id)?.company_name || 'Company'}</small>}
                  <small>Email: {member.email || '--'}</small>
                  <small>Phone: {member.phone || '--'}</small>
                  {member.license_number && <small>License: {member.license_number}{member.license_expiry ? ` · expires ${fmtDate(member.license_expiry)}` : ''}</small>}
                  {member.created_at && <small>Registered: {fmtDate(member.created_at)}</small>}
                  {member.force_password_change && <small>Password change required at next login</small>}
                </div>
                <span className={`status ${member.status === 'SUSPENDED' ? 'inactive' : ''}`}>{member.status || 'ACTIVE'}</span>
                <button
                  className={`small-action ${member.status === 'SUSPENDED' ? '' : 'danger-action'}`}
                  onClick={() => action(
                    `/fleet/staff/${member.id}/status`,
                    { status: member.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED', ...(superAdmin ? { company_id: member.company_id } : {}) },
                    `${member.full_name}'s account ${member.status === 'SUSPENDED' ? 'reactivated' : 'suspended'}.`,
                    'PATCH',
                  )}
                  disabled={loading}
                >
                  {member.status === 'SUSPENDED' ? 'Reactivate' : 'Suspend'}
                </button>
                <button className="small-action" onClick={() => setResetting(member)}>Reset password</button>
              </div>
            )) : (
              <div className="empty-admin"><Users size={22} /><strong>No staff yet</strong><span>Onboard a driver or inspector to give your company operational access.</span></div>
            )}
          </div>
        </section>

        {!superAdmin && (
          <section className="admin-panel">
            <Panel eyebrow="Company staff" title="Onboard driver" copy="The driver is automatically assigned to your company." />
            <form className="admin-form" onSubmit={(event) => { event.preventDefault(); action('/fleet/drivers', form, 'Driver onboarded.'); }}>
              <Field label="Full name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
              <Field label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
              <Field label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
              <Field label="Password" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} minLength="8" required />
              <Field label="License number" value={form.license_number} onChange={(e) => setForm({ ...form, license_number: e.target.value })} required />
              <Field label="License expiry" type="date" value={form.license_expiry} onChange={(e) => setForm({ ...form, license_expiry: e.target.value })} required />
              <button className="admin-primary" disabled={loading}><UserPlus size={16} /> Onboard driver</button>
            </form>
          </section>
        )}
      </div>

      <section className="admin-panel">
        <Panel eyebrow="Boarding control" title="Onboard inspector" copy="Create the inspector account and assign it to trips from Trip dispatch." />
        <form className="admin-form admin-form-wide" onSubmit={(event) => { event.preventDefault(); action('/fleet/staff', { ...inspector, role: 'INSPECTOR' }, 'Inspector onboarded.'); }}>
          {superAdmin && (
            <SelectField label="Company" value={inspector.company_id} onChange={(e) => setInspector({ ...inspector, company_id: e.target.value })} required>
              <option value="">Select company</option>
              {companies.filter((company) => company.status === 'ACTIVE').map((company) => <option key={company.id} value={company.id}>{company.company_name}</option>)}
            </SelectField>
          )}
          <Field label="Full name" value={inspector.full_name} onChange={(e) => setInspector({ ...inspector, full_name: e.target.value })} required />
          <Field label="Email" type="email" value={inspector.email} onChange={(e) => setInspector({ ...inspector, email: e.target.value })} required />
          <Field label="Phone" value={inspector.phone} onChange={(e) => setInspector({ ...inspector, phone: e.target.value })} required />
          <Field label="Temporary password" type="password" value={inspector.password} onChange={(e) => setInspector({ ...inspector, password: e.target.value })} minLength="8" required />
          <button className="admin-primary" disabled={loading}><QrCode size={16} /> Register inspector</button>
        </form>
      </section>

      {resetting && (
        <section className="admin-panel narrow-panel">
          <Panel eyebrow="Credential reset" title={`Reset ${resetting.full_name}'s password`} copy="Choose a temporary password and share it securely." />
          <form className="admin-form" onSubmit={resetPassword}>
            <Field label="Temporary password" type="password" value={temporaryPassword} onChange={(e) => setTemporaryPassword(e.target.value)} minLength="8" required />
            <button className="admin-primary" disabled={loading}>Save new password</button>
            <button type="button" className="small-action" onClick={() => { setResetting(null); setTemporaryPassword(''); }}>Cancel</button>
          </form>
        </section>
      )}
    </div>
  );
}
function ScheduleList({ schedules = [] }) { return <section className="admin-panel"><Panel eyebrow="Network timetable" title="Route schedules" copy="Platform administrators maintain route templates. Use Trip dispatch to assign your bus, driver, and travel date." /><div className="data-list">{schedules.length ? schedules.map((item) => <div className="data-row" key={item.id}><div><strong>{item.origin} → {item.destination}</strong><small>{item.departure_time} → {item.arrival_time} · {money(item.price)}</small></div><span className="status active">{item.status || 'ACTIVE'}</span></div>) : <div className="empty-admin"><CalendarDays size={22} /><strong>No route schedules</strong><span>Ask a platform administrator to create a route schedule before dispatching a trip.</span></div>}</div></section>; }

function Routes({ data, action, loading, readOnly = false }) { const [form, setForm] = useState({ origin: '', destination: '', distance: '', estimated_duration: '' }); return <div className={readOnly ? '' : 'split-layout'}><section className="admin-panel"><Panel eyebrow={readOnly ? 'Platform oversight' : 'Company operations'} title="Routes" copy={readOnly ? 'Monitor routes registered by platform companies. Companies manage their own route definitions.' : 'Create and manage routes for your company.'} />{data.routes.map((route) => <div className="data-row" key={route.id}><div><strong>{route.origin} → {route.destination}</strong><small>{route.distance} km · {route.estimated_duration} min</small></div></div>)}</section>{!readOnly && <section className="admin-panel"><Panel eyebrow="Company operations" title="Create route" copy="Define a route for your company." /><form className="admin-form" onSubmit={(event) => { event.preventDefault(); action('/routes', { ...form, distance: Number(form.distance), estimated_duration: Number(form.estimated_duration) }, 'Route created.'); }}><Field label="Origin" value={form.origin} onChange={(e) => setForm({ ...form, origin: e.target.value })} required /><Field label="Destination" value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} required /><Field label="Distance" type="number" value={form.distance} onChange={(e) => setForm({ ...form, distance: e.target.value })} required /><Field label="Duration" type="number" value={form.estimated_duration} onChange={(e) => setForm({ ...form, estimated_duration: e.target.value })} required /><button className="admin-primary" disabled={loading}><Plus size={16} /> Create route</button></form></section>}</div>; }
function Schedules({ data, action, loading, readOnly = false }) { const [form, setForm] = useState({ route_id: '', departure_time: '', arrival_time: '', price: '' }); async function submit(event) { event.preventDefault(); await action('/schedules', { route_id: form.route_id, departure_time: form.departure_time, arrival_time: form.arrival_time, price: Number(form.price) }, 'Reusable route schedule created.'); } return <div className={readOnly ? '' : 'split-layout'}><section className="admin-panel"><Panel eyebrow={readOnly ? 'Platform oversight' : 'Company operations'} title="Schedules" copy={readOnly ? 'Monitor reusable route timetable templates.' : 'Create reusable route timetable templates. Assign the date, bus, driver, and inspector later from Trip dispatch.'} />{data.schedules.map((item) => <div className="data-row" key={item.id}><div><strong>{item.origin} → {item.destination}</strong><small>{item.departure_time} → {item.arrival_time} · {money(item.price)}</small></div></div>)}</section>{!readOnly && <section className="admin-panel"><Panel eyebrow="Route timetable" title="Create a reusable schedule" copy="Choose only the route, departure time, arrival time, and price." /><form className="admin-form" onSubmit={submit}><SelectField label="Route" value={form.route_id} onChange={(e) => setForm({ ...form, route_id: e.target.value })} required><option value="">Select route</option>{data.routes.map((route) => <option key={route.id} value={route.id}>{route.origin} → {route.destination}</option>)}</SelectField><Field label="Departure" type="time" value={form.departure_time} onChange={(e) => setForm({ ...form, departure_time: e.target.value })} required /><Field label="Arrival" type="time" value={form.arrival_time} onChange={(e) => setForm({ ...form, arrival_time: e.target.value })} required /><Field label="Price" type="number" min="1" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required /><button className="admin-primary" disabled={loading}><CalendarDays size={16} /> Create schedule</button></form></section>}</div>; }
function Dispatch({ data, action, loading, readOnly = false }) { const [form, setForm] = useState({ schedule_id: '', bus_id: '', driver_id: '', inspector_id: '', date: today() }); return <section className="admin-panel"><Panel eyebrow={readOnly ? 'Platform oversight' : 'Daily operations'} title={readOnly ? 'Trips' : 'Publish a trip'} copy={readOnly ? 'Monitor company trips and operational flow. Company admins dispatch their own trips.' : 'Choose the travel date, bus, driver, and inspector for this departure.'} />{readOnly ? data.trips.map((trip) => <div className="data-row" key={trip.id}><div><strong>{trip.origin} → {trip.destination}</strong><small>{trip.trip_date} · {trip.trip_status} · Driver: {trip.driver_name || '--'} · Inspector: {trip.inspector_name || '--'} · {trip.company_name || 'Company'}</small></div></div>) : <form className="admin-form admin-form-wide" onSubmit={(event) => { event.preventDefault(); action('/trips', form, 'Dated trip published.'); }}><SelectField label="Schedule" value={form.schedule_id} onChange={(e) => setForm({ ...form, schedule_id: e.target.value })} required><option value="">Select schedule</option>{data.schedules.map((item) => <option key={item.id} value={item.id}>{item.origin} → {item.destination} · {item.departure_time}–{item.arrival_time}</option>)}</SelectField><Field label="Travel date" type="date" min={today()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required /><SelectField label="Bus number" value={form.bus_id} onChange={(e) => setForm({ ...form, bus_id: e.target.value })} required><option value="">Select bus</option>{data.buses.map((item) => <option key={item.id} value={item.id}>{item.plate_number} · {item.capacity} seats</option>)}</SelectField><SelectField label="Driver" value={form.driver_id} onChange={(e) => setForm({ ...form, driver_id: e.target.value })} required><option value="">Select available driver</option>{data.drivers.filter((item) => item.status === 'AVAILABLE').map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</SelectField><SelectField label="Inspector" value={form.inspector_id} onChange={(e) => setForm({ ...form, inspector_id: e.target.value })} required><option value="">Select inspector</option>{data.staff.filter((item) => item.role === 'INSPECTOR' && item.status === 'ACTIVE').map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</SelectField><button className="admin-primary" disabled={loading}><CalendarDays size={16} /> Publish trip</button></form>}</section>; }
function Reports() { const [report, setReport] = useState(null); const [error, setError] = useState(''); useEffect(() => { api('/analytics').then((payload) => setReport(payload.data)).catch((reason) => setError(reason.message)); }, []); if (error) return <section className="admin-panel"><Panel eyebrow="Reports" title="Analytics unavailable" copy={error} /></section>; if (!report) return <section className="admin-panel"><Panel eyebrow="Reports" title="Loading analytics..." copy="Preparing the latest operational report." /></section>; const summary = report.summary || {}; return <section className="admin-panel"><Panel eyebrow="Reports" title="Operational analytics" copy="Revenue, bookings, occupancy, and trip performance for your authorized scope." /><div className="stat-grid"><Stat label="Trips" value={summary.trips || 0} /><Stat label="Bookings" value={summary.bookings || 0} /><Stat label="Seats sold" value={summary.seats_sold || 0} /><Stat label="Revenue" value={money(summary.revenue)} /></div></section>; }
function Bookings({ bookings = [], companies = [], superAdmin = false }) {
  const [companyId, setCompanyId] = useState('');
  const [rows, setRows] = useState(bookings);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!superAdmin) {
      setRows(bookings);
      return undefined;
    }
    let active = true;
    const query = new URLSearchParams({ page: String(page), limit: '100' });
    if (companyId) query.set('company_id', companyId);
    setLoading(true);
    setError('');
    api(`/bookings?${query}`)
      .then((payload) => {
        if (!active) return;
        setRows(payload.data?.bookings || []);
        setPagination(payload.pagination || null);
      })
      .catch((reason) => { if (active) setError(reason.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [bookings, companyId, page, superAdmin]);

  return <section className="admin-panel">
    <Panel eyebrow="Passenger activity" title="Bookings" copy={superAdmin ? 'Review reservations by operator across the platform.' : 'Review reservations visible to your role.'} />
    {superAdmin && <div className="booking-filters">
      <SelectField label="Company" value={companyId} onChange={(event) => { setCompanyId(event.target.value); setPage(1); }}>
        <option value="">All companies</option>
        {companies.map((company) => <option key={company.id} value={company.id}>{company.company_name}</option>)}
      </SelectField>
      {pagination && <span>{Number(pagination.total || 0).toLocaleString()} bookings</span>}
    </div>}
    {error && <div className="admin-notice">{error}</div>}
    {loading && <p className="muted">Loading bookings…</p>}
    {!loading && !rows.length && <div className="empty-admin"><ClipboardList size={22} /><strong>No bookings found</strong><span>Bookings for the selected company will appear here.</span></div>}
    {!!rows.length && <div className="table-wrap"><table>
      <thead><tr>{superAdmin && <th>Company</th>}<th>Passenger</th><th>Journey</th><th>Seat</th><th>Status</th><th>Amount</th></tr></thead>
      <tbody>{rows.map((booking) => <tr key={booking.id}>
        {superAdmin && <td>{booking.company_name || companies.find((company) => company.id === booking.company_id)?.company_name || '--'}</td>}
        <td>{booking.passenger_name || '--'}</td>
        <td>{booking.origin || '--'} → {booking.destination || '--'}</td>
        <td>{booking.seat_number}</td>
        <td>{booking.booking_status}</td>
        <td>{money(booking.total_price)}</td>
      </tr>)}</tbody>
    </table></div>}
    {superAdmin && pagination?.pages > 1 && <div className="booking-pagination">
      <button className="small-action" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1 || loading}>Previous</button>
      <span>Page {pagination.page} of {pagination.pages}</span>
      <button className="small-action" onClick={() => setPage((current) => Math.min(pagination.pages, current + 1))} disabled={page >= pagination.pages || loading}>Next</button>
    </div>}
  </section>;
}
function Scanner() { const [qr, setQr] = useState(''); const [notice, setNotice] = useState(null); async function submit(event) { event.preventDefault(); try { const payload = await api('/tickets/verify', { method: 'POST', body: JSON.stringify({ qr_code: qr }) }); setNotice({ message: `Ticket ${payload.data.ticket.ticket_number} verified.`, success: true }); } catch (error) { setNotice({ message: error.message }); } } return <section className="admin-panel narrow-panel"><Panel eyebrow="Boarding control" title="Verify ticket" copy="Consume a QR ticket through the backend." /><form className="admin-form" onSubmit={submit}><textarea value={qr} onChange={(e) => setQr(e.target.value)} placeholder="Paste QR payload" required /><button className="admin-primary">Verify ticket <ArrowRight size={17} /></button></form><Notice notice={notice} /></section>; }
function MapPinIcon(props) { return <Activity {...props} />; }

// ═══════════════════════════════════════════════════════════════════════
//  AI Insights — Gemini-powered business intelligence for admins
// ═══════════════════════════════════════════════════════════════════════

function escHtml(s) { return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }

function AIInsights({ data }) {
  const [aiHealth, setAiHealth] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [form, setForm] = useState({ route_id: '', trip_date: today(), departure_time: '', capacity: '48', avg_ticket_price_etb: '85', previous_demand: '40', distance_km: '120', planned_duration_minutes: '180', traffic_index: '0.3', weather_index: '0.2', is_holiday: false, additional_context: '' });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    api('/ai/health').then((p) => setAiHealth(p.data)).catch(() => {});
    api('/ai/models/metrics').then((p) => setMetrics(p.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!form.route_id && data.routes.length) {
      setForm((current) => ({ ...current, route_id: String(data.routes[0].id) }));
    }
  }, [data.routes, form.route_id]);

  async function generate(event) {
    event.preventDefault();
    setLoading(true); setError(null); setResult(null);
    try {
      const payload = await api('/ai/insights', {
        method: 'POST',
        body: JSON.stringify({
          route_id: Number(form.route_id),
          trip_date: form.trip_date || today(),
          departure_time: form.departure_time || undefined,
          capacity: parseFloat(form.capacity) || 48,
          avg_ticket_price_etb: parseFloat(form.avg_ticket_price_etb) || 85,
          previous_demand: parseFloat(form.previous_demand) || undefined,
          distance_km: parseFloat(form.distance_km) || undefined,
          planned_duration_minutes: parseFloat(form.planned_duration_minutes) || undefined,
          traffic_index: parseFloat(form.traffic_index) || undefined,
          weather_index: parseFloat(form.weather_index) || undefined,
          is_holiday: form.is_holiday ? 1 : 0,
          additional_context: form.additional_context || undefined,
        }),
      });
      setResult(payload.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const modelsReady = aiHealth?.models_ready;
  const geminiReady = aiHealth?.gemini_ready;

  return (
    <div className="admin-stack">
      {/* Status banner */}
      <div className="split-layout">
        <div className="admin-panel" style={{ padding: '18px 23px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Sparkles size={18} style={{ color: geminiReady ? '#238b8b' : '#ce6941' }} />
            <strong style={{ fontSize: '14px' }}>Gemini AI</strong>
            <span className={`status ${geminiReady ? '' : 'pending'}`} style={{ marginLeft: 'auto' }}>{geminiReady ? 'Ready' : 'Offline'}</span>
          </div>
        </div>
        <div className="admin-panel" style={{ padding: '18px 23px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Activity size={18} style={{ color: modelsReady ? '#238b8b' : '#ce6941' }} />
            <strong style={{ fontSize: '14px' }}>ML Models</strong>
            <span className={`status ${modelsReady ? '' : 'pending'}`} style={{ marginLeft: 'auto' }}>{modelsReady ? 'Trained' : 'Not trained'}</span>
          </div>
        </div>
      </div>

      {/* Model metrics */}
      {metrics?.metrics && (metrics.metrics.demand?.best_model || metrics.metrics.eta?.best_model) && (
        <div className="split-layout">
          {metrics.metrics.demand?.best_model && (
            <div className="admin-panel">
              <Panel eyebrow="Demand model" title={metrics.metrics.demand.best_model} copy={`RMSE: ${metrics.metrics.demand.best_metric?.toFixed(2) || '--'} | Train rows: ${metrics.metrics.demand.train_rows || '--'} | Test rows: ${metrics.metrics.demand.test_rows || '--'}`} />
            </div>
          )}
          {metrics.metrics.eta?.best_model && (
            <div className="admin-panel">
              <Panel eyebrow="ETA model" title={metrics.metrics.eta.best_model} copy={`RMSE: ${metrics.metrics.eta.best_metric?.toFixed(2) || '--'} | Train rows: ${metrics.metrics.eta.train_rows || '--'} | Test rows: ${metrics.metrics.eta.test_rows || '--'}`} />
            </div>
          )}
        </div>
      )}

      {/* Insight form */}
      <div className="split-layout">
        <section className="admin-panel">
          <Panel eyebrow="Business intelligence" title="Generate insight" copy="Enter route parameters. Gemini will combine the demand forecast, ETA prediction, and scenario analysis into a management briefing." />
          <form className="admin-form" onSubmit={generate}>
            <SelectField label="Company route" value={form.route_id} onChange={(e) => setForm({ ...form, route_id: e.target.value })} required disabled={!data.routes.length}>
              <option value="">Select a route</option>
              {data.routes.map((route) => <option value={route.id} key={route.id}>{route.origin} → {route.destination}</option>)}
            </SelectField>
            {!data.routes.length && <p className="muted">No company routes are available for AI insights.</p>}
            <label className="admin-field"><span>Trip date</span><input type="date" value={form.trip_date} onChange={(e) => setForm({ ...form, trip_date: e.target.value })} /></label>
            <label className="admin-field"><span>Departure time</span><input type="datetime-local" value={form.departure_time} onChange={(e) => setForm({ ...form, departure_time: e.target.value })} /></label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <label className="admin-field"><span>Capacity (seats)</span><input type="number" min="1" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} /></label>
              <label className="admin-field"><span>Avg price (ETB)</span><input type="number" min="0" step="0.5" value={form.avg_ticket_price_etb} onChange={(e) => setForm({ ...form, avg_ticket_price_etb: e.target.value })} /></label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <label className="admin-field"><span>Prev demand</span><input type="number" min="0" value={form.previous_demand} onChange={(e) => setForm({ ...form, previous_demand: e.target.value })} /></label>
              <label className="admin-field"><span>Distance (km)</span><input type="number" min="1" value={form.distance_km} onChange={(e) => setForm({ ...form, distance_km: e.target.value })} /></label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <label className="admin-field"><span>Traffic index (0-1)</span><input type="number" min="0" max="1" step="0.01" value={form.traffic_index} onChange={(e) => setForm({ ...form, traffic_index: e.target.value })} /></label>
              <label className="admin-field"><span>Weather index (0-1)</span><input type="number" min="0" max="1" step="0.01" value={form.weather_index} onChange={(e) => setForm({ ...form, weather_index: e.target.value })} /></label>
            </div>
            <label className="admin-field"><span>Additional context (optional)</span><textarea rows="2" style={{ resize: 'vertical' }} placeholder="e.g. peak season, road works, new competitor..." value={form.additional_context} onChange={(e) => setForm({ ...form, additional_context: e.target.value })} /></label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', fontWeight: '700', color: '#385269' }}>
              <input type="checkbox" checked={form.is_holiday} onChange={(e) => setForm({ ...form, is_holiday: e.target.checked })} />
              Is holiday
            </label>
            <button className="admin-primary" disabled={loading || !data.routes.length}>
              <Sparkles size={16} /> {loading ? 'Generating...' : 'Generate insight'}
            </button>
          </form>
        </section>

        {/* Results */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {error && <div className="admin-notice">{error}</div>}

          {loading && !result && (
            <div className="admin-panel" style={{ textAlign: 'center', padding: '40px 24px', color: '#879395' }}>
              <Sparkles size={32} style={{ margin: '0 auto 12px', display: 'block', color: '#238b8b', opacity: 0.5 }} />
              <p style={{ fontSize: '13px' }}>Querying demand forecast, ETA model, and Gemini...</p>
            </div>
          )}

          {result && (
            <>
              {/* KPI cards */}
              {(result.demand_kpis || result.eta_kpis) && (
                <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
                  {result.demand_kpis && <>
                    <InsightStat label="Occupancy" value={`${(result.demand_kpis.occupancy_pct * 100).toFixed(1)}%`} sub={result.demand_kpis.utilisation_band} />
                    <InsightStat label="Tickets" value={Math.round(result.demand_kpis.predicted_tickets).toLocaleString()} sub={`of ${result.demand_kpis.capacity} seats`} />
                    <InsightStat label="Revenue est." value={`${Math.round(result.demand_kpis.revenue_estimate_etb).toLocaleString()} ETB`} sub={`${Math.round(result.demand_kpis.lost_revenue_etb).toLocaleString()} ETB lost`} />
                  </>}
                  {result.eta_kpis && <InsightStat label="Delay" value={`${result.eta_kpis.delay_minutes > 0 ? '+' : ''}${result.eta_kpis.delay_minutes.toFixed(0)} min`} sub={`${result.eta_kpis.delay_band} | ${result.eta_kpis.punctuality_score}/100`} />}
                </div>
              )}

              {/* Scenarios */}
              {result.scenarios?.length > 0 && (
                <div className="admin-panel">
                  <Panel eyebrow="Scenario analysis" title="What-if estimates" copy="Deterministic calculations from the analytics engine." />
                  {result.scenarios.map((s, i) => (
                    <div className="data-row" key={i}>
                      <div>
                        <strong>{s.label}</strong>
                        <small>{s.action}</small>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <strong style={{ color: s.expected_revenue_etb >= 0 ? '#16624f' : '#ce6941' }}>
                          {s.expected_revenue_etb >= 0 ? '+' : ''}{Math.round(s.expected_revenue_etb).toLocaleString()} ETB
                        </strong>
                        <small>~{Math.round(s.expected_passengers)} passengers</small>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Alerts */}
              {result.flags?.length > 0 && (
                <div style={{ padding: '14px 16px', borderRadius: '5px', background: '#f8e2da', border: '1px solid #f0c9bc' }}>
                  <p style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#a54832', margin: '0 0 8px' }}>Operational alerts</p>
                  {result.flags.map((f, i) => <p key={i} style={{ fontSize: '12px', color: '#9e442e', marginBottom: '4px' }}>| {f}</p>)}
                </div>
              )}

              {/* Gemini narrative */}
              <div className="admin-panel">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                  <h2 style={{ margin: 0, font: '700 20px Space Grotesk, sans-serif' }}>Business intelligence briefing</h2>
                  <span className={`status ${result.gemini_available ? '' : 'pending'}`}>{result.gemini_available ? 'Gemini Flash' : 'Structured summary'}</span>
                </div>
                <InsightNarrative text={result.insight} />
              </div>
            </>
          )}

          {!loading && !result && !error && (
            <div className="admin-panel" style={{ textAlign: 'center', padding: '40px 24px', color: '#879395' }}>
              <Sparkles size={32} style={{ margin: '0 auto 12px', display: 'block', opacity: 0.35 }} />
              <p style={{ fontSize: '13px' }}>Fill in the route parameters and click <strong>Generate insight</strong> to get a business intelligence briefing powered by Gemini.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function InsightStat({ label, value, sub }) {
  return <div className="stat-card"><strong style={{ fontSize: '20px' }}>{value}</strong><small>{label}</small><small style={{ fontSize: '10px', color: '#a5aeae' }}>{sub}</small></div>;
}

function InsightNarrative({ text }) {
  if (!text) return <p className="muted">No narrative available.</p>;
  const paragraphs = text.split(/\n{2,}|\n(?=FACT|ANALYSIS|RECOMMENDATION)/g).map(p => p.trim()).filter(Boolean);
  const labelStyles = { 'FACT': { bg: '#e8f4f4', border: '#238b8b', icon: 'F' }, 'ANALYSIS': { bg: '#ece8f8', border: '#7c6bb5', icon: 'A' }, 'RECOMMENDATION': { bg: '#e8f6ee', border: '#2d9d6e', icon: 'R' } };
  return <div className="insight-narrative">{paragraphs.map((para, i) => {
    let label = null, body = para;
    for (const key of Object.keys(labelStyles)) { if (para.startsWith(key + ':') || para.startsWith(key + ' ')) { label = key; body = para.slice(key.length).replace(/^[:\s]+/, '').trim(); break; } }
    if (label) { const s = labelStyles[label]; return <div key={i} className="insight-block" style={{ background: s.bg, borderLeft: `3px solid ${s.border}` }}><span className="insight-label" style={{ color: s.border }}>{label}</span><p>{escHtml(body)}</p></div>; }
    return <p key={i} style={{ fontSize: '13px', color: '#879395', lineHeight: 1.6, marginBottom: '10px' }}>{escHtml(para)}</p>;
  })}</div>;
}
