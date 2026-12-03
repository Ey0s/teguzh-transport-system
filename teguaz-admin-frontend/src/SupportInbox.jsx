import { useEffect, useState } from 'react';
import { AlertTriangle, LifeBuoy, RefreshCw } from 'lucide-react';

const SUPPORT_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

export function countOpenSupportCases(requests = []) {
  return requests.filter((request) => ['OPEN', 'IN_PROGRESS'].includes(request.status)).length;
}

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : 'Date unavailable';
}

function formatMoney(value) {
  return `${Number(value || 0).toLocaleString()} ETB`;
}

export function SupportInbox({ api, onCountChange }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadRequests() {
    setLoading(true);
    setError('');
    try {
      const payload = await api('/support');
      const nextRequests = payload.data?.requests || [];
      setRequests(nextRequests);
      onCountChange?.(countOpenSupportCases(nextRequests));
    } catch (reason) {
      setError(reason.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadRequests(); }, [api]);

  async function updateStatus(requestId, status) {
    setWorkingId(requestId);
    setError('');
    setNotice('');
    try {
      const payload = await api(`/support/${requestId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      const nextRequests = requests.map((request) => (
        request.id === requestId ? { ...request, ...payload.data?.request, status } : request
      ));
      setRequests(nextRequests);
      onCountChange?.(countOpenSupportCases(nextRequests));
      setNotice('Support case status updated.');
    } catch (reason) {
      setError(reason.message);
      try {
        const refreshed = await api('/support');
        const nextRequests = refreshed.data?.requests || [];
        setRequests(nextRequests);
        onCountChange?.(countOpenSupportCases(nextRequests));
      } catch (refreshError) {
        setError(`${reason.message} Refresh failed: ${refreshError.message}`);
      }
    } finally {
      setWorkingId('');
    }
  }

  return <div className="support-inbox">
    <section className="admin-panel">
      <div className="support-inbox-heading">
        <div>
          <p className="eyebrow">Passenger care</p>
          <h2>Support inbox</h2>
          <p>Messages linked to your company’s bookings, including refund escalations.</p>
        </div>
        <button className="small-action" onClick={loadRequests} disabled={loading}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {error && <div className="admin-notice">{error}</div>}
      {notice && <div className="admin-notice success">{notice}</div>}
      {loading && <p className="muted">Loading company support cases…</p>}
      {!loading && requests.length === 0 && <div className="empty-admin">
        <LifeBuoy size={24} />
        <strong>No support messages</strong>
        <span>Passenger cases associated with your company will appear here.</span>
      </div>}

      {!loading && requests.map((request) => (
        <article className="support-case" key={request.id}>
          <div className="support-case-top">
            <div>
              <p className="eyebrow">{request.full_name || 'Passenger'}{request.email ? ` · ${request.email}` : ''}</p>
              <h3>{request.subject}</h3>
            </div>
            <label className="support-status-field">
              <span>Case status</span>
              <select value={request.status} onChange={(event) => updateStatus(request.id, event.target.value)} disabled={workingId === request.id}>
                {SUPPORT_STATUSES.map((status) => <option value={status} key={status}>{status.replaceAll('_', ' ')}</option>)}
              </select>
            </label>
          </div>
          <p className="support-case-description">{request.description}</p>
          <div className="support-case-meta">
            <span>Submitted {formatDate(request.created_at)}</span>
            {request.booking_id && <span>Booking {request.booking_id}</span>}
          </div>
          {request.refund_id && <div className="support-refund-notice">
            <AlertTriangle size={17} />
            <div>
              <strong>Refund {request.refund_status || 'NEEDS REVIEW'} · {formatMoney(request.refund_amount)}</strong>
              <span>Refund ID: {request.refund_id} · {Number(request.refund_attempt_count || 0)} automated attempts</span>
              <span>Changing this support case status does not issue or reconcile the refund.</span>
            </div>
          </div>}
        </article>
      ))}
    </section>
  </div>;
}
