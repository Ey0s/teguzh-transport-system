import { useState, useEffect } from 'react';
import { Send, HelpCircle, CheckCircle2, Package } from 'lucide-react';
import { supportApi } from '../api/support.js';
import { bookingsApi } from '../api/bookings.js';
import { api } from '../api/client.js';
import { useLang } from '../context/LanguageContext.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import LoadingSpinner from '../components/LoadingSpinner.jsx';
import styles from './Support.module.css';

export default function Support() {
  const { t } = useLang();

  const [tickets, setTickets] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [companyId, setCompanyId] = useState('');
  const [companySelections, setCompanySelections] = useState({});
  const [ticketSearch, setTicketSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [companiesLoading, setCompaniesLoading] = useState(true);
  const [ticketsError, setTicketsError] = useState('');
  const [bookingsError, setBookingsError] = useState('');
  const [companiesError, setCompaniesError] = useState('');
  const [routingTicketId, setRoutingTicketId] = useState('');
  const [routingMessage, setRoutingMessage] = useState('');

  // Form State
  const [subject, setSubject] = useState('');
  const [bookingId, setBookingId] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState(null);

  useEffect(() => {
    let active = true;
    async function loadTickets() {
      try {
        const res = await supportApi.list();
        if (active) setTickets(res.data?.requests || res.data || []);
      } catch (error) {
        if (active) setTicketsError(error.message || 'Unable to load your support requests.');
      } finally {
        if (active) setLoading(false);
      }
    }
    async function loadBookings() {
      try {
        const res = await bookingsApi.getMyBookings({ limit: 100 });
        if (active) setBookings(res.data?.bookings || []);
      } catch (error) {
        if (active) setBookingsError(error.message || 'Unable to load your bookings.');
      }
    }
    async function loadCompanies() {
      try {
        const res = await api.get('/companies?status=ACTIVE');
        if (active) setCompanies(res.data?.companies || []);
      } catch (error) {
        if (active) setCompaniesError(error.message || 'Unable to load bus companies.');
      } finally {
        if (active) setCompaniesLoading(false);
      }
    }
    loadTickets();
    loadBookings();
    loadCompanies();
    return () => { active = false; };
  }, []);

  const handleRouteTicket = async (requestId) => {
    const selectedCompanyId = companySelections[requestId];
    if (!selectedCompanyId) return;

    setRoutingTicketId(requestId);
    setRoutingMessage('');
    setTicketsError('');
    try {
      const res = await supportApi.assignCompany(requestId, selectedCompanyId);
      const updatedRequest = res.data?.request || res.data;
      const companyName = companies.find((company) => company.id === selectedCompanyId)?.company_name;
      setTickets((previous) => previous.map((request) => (
        request.id === requestId ? { ...request, ...updatedRequest, company_name: companyName } : request
      )));
      setRoutingMessage(`Your request was sent to ${companyName || 'the selected company'}.`);
    } catch (error) {
      setTicketsError(error.message || 'Unable to route this support request.');
    } finally {
      setRoutingTicketId('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmittedMessage(null);

    const payload = {
      subject,
      booking_id: bookingId,
      company_id: bookingId ? '' : companyId,
      description,
    };

    try {
      const res = await supportApi.create(payload);
      const newTicket = res.data?.request || res.data;
      const companyName = companies.find((company) => company.id === newTicket.company_id)?.company_name;
      setTickets((prev) => [{ ...newTicket, company_name: companyName }, ...prev]);
    } catch (err) {
      setSubmittedMessage(err.message || 'Unable to submit this support request. Please try again.');
      return;
    } finally {
      setSubmitting(false);
    }
    setSubmittedMessage('Support request received! Our support agent will contact you shortly.');
    setSubject('');
    setBookingId('');
    setCompanyId('');
    setDescription('');
  };

  const matchingBookings = bookings.filter((booking) => {
    const query = ticketSearch.trim().toLowerCase();
    if (!query) return true;
    return [
      booking.ticket?.ticket_number,
      booking.reference,
      booking.origin,
      booking.destination,
    ].some((value) => String(value || '').toLowerCase().includes(query));
  });

  return (
    <div className={`page ${styles.supportPage}`}>
      <div className="container">
        <div className={styles.header}>
          <h1 className={styles.title}>{t('support')}</h1>
          <p className={styles.subtitle}>
            Link a booking to send your message to the company that operated it. Refund review cases are linked automatically.
          </p>
        </div>

        {/* Form & Existing Tickets Layout */}
        <div className={styles.mainGrid}>
          {/* Create Request Form */}
          <div className={`glass-card ${styles.formCard}`}>
            <div className={styles.cardHeader}>
              <HelpCircle size={20} className={styles.formIcon} />
              <h2 className={styles.cardTitle}>{t('createTicket')}</h2>
            </div>

            {submittedMessage && (
              <div className={styles.successBanner}>
                <CheckCircle2 size={18} />
                <span>{submittedMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className={styles.form}>
              <div className={styles.inputGroup}>
                <label className={styles.label} htmlFor="support-ticket-search">Find trip by ticket number</label>
                <input
                  id="support-ticket-search"
                  type="search"
                  value={ticketSearch}
                  onChange={(e) => setTicketSearch(e.target.value)}
                  placeholder="Enter ticket number, e.g. TG-2026-..."
                />
                <label className={styles.label} htmlFor="support-booking">Related booking (optional)</label>
                <select
                  id="support-booking"
                  value={bookingId}
                  onChange={(e) => setBookingId(e.target.value)}
                  className={styles.select}
                >
                  <option value="">General support request</option>
                  {matchingBookings.map((booking) => (
                    <option key={booking.id} value={booking.id}>
                      {booking.origin || 'Origin'} → {booking.destination || 'Destination'} · {booking.ticket?.ticket_number ? `Ticket ${booking.ticket.ticket_number}` : `Booking ${booking.reference}`} · {booking.departure_date || 'date unavailable'}
                    </option>
                  ))}
                </select>
                <span className={styles.fieldHint}>
                  {ticketSearch && matchingBookings.length === 0
                    ? 'No matching trip found. Check the ticket number and try again.'
                    : bookingId
                      ? 'This request will be sent to the company that operated the selected trip.'
                      : 'Choose a company for this general request so it appears in that company’s support inbox.'}
                </span>
              </div>

              {!bookingId && (
                <div className={styles.inputGroup}>
                  <label className={styles.label} htmlFor="support-company">Send general request to</label>
                  <select
                    id="support-company"
                    value={companyId}
                    onChange={(e) => setCompanyId(e.target.value)}
                    className={styles.select}
                    required
                    disabled={companiesLoading || companies.length === 0}
                  >
                    <option value="">{companiesLoading ? 'Loading companies...' : 'Select a bus company'}</option>
                    {companies.map((company) => (
                      <option key={company.id} value={company.id}>{company.company_name}</option>
                    ))}
                  </select>
                  {companiesError && <p className={styles.errorBanner}>{companiesError}</p>}
                  {!companiesLoading && companies.length === 0 && !companiesError && (
                    <span className={styles.fieldHint}>No active bus companies are available right now.</span>
                  )}
                </div>
              )}

              <div className={styles.inputGroup}>
                <label className={styles.label} htmlFor="support-subject">{t('subject')}</label>
                <input
                  id="support-subject"
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Left bag on bus or trip cancellation refund"
                />
              </div>

              <div className={styles.inputGroup}>
                <label className={styles.label} htmlFor="support-description">{t('description')}</label>
                <textarea
                  id="support-description"
                  required
                  rows={5}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Provide all details, including bus plate number, departure date, seat number, and item description..."
                />
              </div>

              <button
                type="submit"
                disabled={submitting || (!bookingId && (!companyId || companiesLoading || companies.length === 0))}
                className={`btn-primary ${styles.submitBtn}`}
              >
                <Send size={16} />
                <span>{submitting ? 'Submitting Request...' : t('submitTicket')}</span>
              </button>
            </form>
          </div>

          {/* Existing Tickets List */}
          <div className={styles.ticketsCol}>
            <h2 className={styles.listHeading}>{t('myTicketsSupport')}</h2>

            {ticketsError && <p className={styles.errorBanner}>{ticketsError}</p>}
            {routingMessage && <div className={styles.successBanner}><CheckCircle2 size={18} /><span>{routingMessage}</span></div>}
            {bookingsError && <p className={styles.errorBanner}>{bookingsError}</p>}
            {loading ? (
              <LoadingSpinner text="Loading tickets..." />
            ) : tickets.length === 0 ? (
              <div className={`glass-card ${styles.emptyBox}`}>
                <Package size={36} className={styles.emptyIcon} />
                <p>No support requests submitted yet.</p>
              </div>
            ) : (
              <div className={styles.ticketsList}>
                {tickets.map((req) => (
                  <div key={req.id} className={`glass-card ${styles.ticketItem}`}>
                    <div className={styles.itemTop}>
                      <h4 className={styles.itemSubject}>{req.subject}</h4>
                      <StatusBadge status={req.status || 'OPEN'} size="sm" />
                    </div>
                    <p className={styles.itemDesc}>{req.description}</p>
                    <span className={styles.itemDate}>
                      Submitted: {req.created_at ? new Date(req.created_at).toLocaleDateString() : 'Date unavailable'}
                    </span>
                    {req.company_name && <span className={styles.itemDate}>Sent to {req.company_name}</span>}
                    {!req.booking_id && !req.company_id && (
                      <div className={styles.ticketRouting}>
                        <label className={styles.label} htmlFor={`route-ticket-${req.id}`}>Send this request to a company</label>
                        <div className={styles.ticketRoutingControls}>
                          <select
                            id={`route-ticket-${req.id}`}
                            value={companySelections[req.id] || ''}
                            onChange={(e) => setCompanySelections((current) => ({ ...current, [req.id]: e.target.value }))}
                            className={styles.select}
                            disabled={companiesLoading || companies.length === 0 || routingTicketId === req.id}
                          >
                            <option value="">{companiesLoading ? 'Loading companies...' : 'Select a bus company'}</option>
                            {companies.map((company) => (
                              <option key={company.id} value={company.id}>{company.company_name}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className={`btn-primary ${styles.routeBtn}`}
                            onClick={() => handleRouteTicket(req.id)}
                            disabled={!companySelections[req.id] || routingTicketId === req.id}
                          >
                            {routingTicketId === req.id ? 'Sending...' : 'Send to company'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
