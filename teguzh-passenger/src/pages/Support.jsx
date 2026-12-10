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
  const { t, lang } = useLang();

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
        if (active) setTicketsError(error.message || t('unableLoadSupportRequests'));
      } finally {
        if (active) setLoading(false);
      }
    }
    async function loadBookings() {
      try {
        const res = await bookingsApi.getMyBookings({ limit: 100 });
        if (active) setBookings(res.data?.bookings || []);
      } catch (error) {
        if (active) setBookingsError(error.message || t('unableLoadBookings'));
      }
    }
    async function loadCompanies() {
      try {
        const res = await api.get('/companies?status=ACTIVE');
        if (active) setCompanies(res.data?.companies || []);
      } catch (error) {
        if (active) setCompaniesError(error.message || t('unableLoadCompanies'));
      } finally {
        if (active) setCompaniesLoading(false);
      }
    }
    loadTickets();
    loadBookings();
    loadCompanies();
    return () => { active = false; };
  }, [t]);

  const handleRouteTicket = async (requestId) => {
    const selectedCompanyId = companySelections[requestId];
    if (!selectedCompanyId) return;

    setRoutingTicketId(requestId);
    setRoutingMessage('');
    setTicketsError('');
    try {
      const res = await supportApi.assignCompany(requestId, selectedCompanyId);
      const updatedRequest = res.data?.request || res.data;
      setTickets((previous) => previous.map((request) => (
        request.id === requestId ? { ...request, ...updatedRequest, company_name: companyName } : request
      )));
      setRoutingMessage(t('requestSentToCompany'));
    } catch (error) {
      setTicketsError(error.message || t('unableRouteSupport'));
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
      setSubmittedMessage(err.message || t('unableSubmitSupport'));
      return;
    } finally {
      setSubmitting(false);
    }
    setSubmittedMessage(t('supportRequestReceived'));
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
            {t('supportSubtitle')}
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
                <label className={styles.label} htmlFor="support-ticket-search">{t('findTripByTicket')}</label>
                <input
                  id="support-ticket-search"
                  type="search"
                  value={ticketSearch}
                  onChange={(e) => setTicketSearch(e.target.value)}
                  placeholder={t('ticketSearchPlaceholder')}
                />
                <label className={styles.label} htmlFor="support-booking">{t('relatedBookingOptional')}</label>
                <select
                  id="support-booking"
                  value={bookingId}
                  onChange={(e) => setBookingId(e.target.value)}
                  className={styles.select}
                >
                  <option value="">{t('generalSupportRequest')}</option>
                  {matchingBookings.map((booking) => (
                    <option key={booking.id} value={booking.id}>
                      {booking.origin || t('origin')} → {booking.destination || t('destination')} · {booking.ticket?.ticket_number ? `${t('ticketNumber')} ${booking.ticket.ticket_number}` : `${t('bookingReference')} ${booking.reference}`} · {booking.departure_date || t('dateUnavailable')}
                    </option>
                  ))}
                </select>
                <span className={styles.fieldHint}>
                  {ticketSearch && matchingBookings.length === 0
                    ? t('noMatchingTrip')
                    : bookingId
                      ? t('companyHandlesBooking')
                      : t('chooseCompanyForRequest')}
                </span>
              </div>

              {!bookingId && (
                <div className={styles.inputGroup}>
                  <label className={styles.label} htmlFor="support-company">{t('sendGeneralRequestTo')}</label>
                  <select
                    id="support-company"
                    value={companyId}
                    onChange={(e) => setCompanyId(e.target.value)}
                    className={styles.select}
                    required
                    disabled={companiesLoading || companies.length === 0}
                  >
                    <option value="">{companiesLoading ? t('loadingCompanies') : t('selectBusCompany')}</option>
                    {companies.map((company) => (
                      <option key={company.id} value={company.id}>{company.company_name}</option>
                    ))}
                  </select>
                  {companiesError && <p className={styles.errorBanner}>{companiesError}</p>}
                  {!companiesLoading && companies.length === 0 && !companiesError && (
                    <span className={styles.fieldHint}>{t('noActiveBusCompanies')}</span>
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
                  placeholder={t('subjectPlaceholder')}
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
                  placeholder={t('supportDescriptionPlaceholder')}
                />
              </div>

              <button
                type="submit"
                disabled={submitting || (!bookingId && (!companyId || companiesLoading || companies.length === 0))}
                className={`btn-primary ${styles.submitBtn}`}
              >
                <Send size={16} />
                <span>{submitting ? t('submittingRequest') : t('submitTicket')}</span>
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
              <LoadingSpinner text={t('loadingTickets')} />
            ) : tickets.length === 0 ? (
              <div className={`glass-card ${styles.emptyBox}`}>
                <Package size={36} className={styles.emptyIcon} />
                <p>{t('noSupportRequests')}</p>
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
                      {t('submittedAt')} {req.created_at ? new Date(req.created_at).toLocaleDateString(lang === 'am' ? 'am-ET' : lang === 'om' ? 'om-ET' : 'en') : t('dateUnavailable')}
                    </span>
                    {req.company_name && <span className={styles.itemDate}>{t('sentToCompany')} {req.company_name}</span>}
                    {!req.booking_id && !req.company_id && (
                      <div className={styles.ticketRouting}>
                        <label className={styles.label} htmlFor={`route-ticket-${req.id}`}>{t('routeRequestToCompany')}</label>
                        <div className={styles.ticketRoutingControls}>
                          <select
                            id={`route-ticket-${req.id}`}
                            value={companySelections[req.id] || ''}
                            onChange={(e) => setCompanySelections((current) => ({ ...current, [req.id]: e.target.value }))}
                            className={styles.select}
                            disabled={companiesLoading || companies.length === 0 || routingTicketId === req.id}
                          >
                            <option value="">{companiesLoading ? t('loadingCompanies') : t('selectBusCompany')}</option>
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
                            {routingTicketId === req.id ? t('sending') : t('sendToCompany')}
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
