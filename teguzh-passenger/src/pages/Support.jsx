import { useState, useEffect } from 'react';
import { 
  Headphones, 
  Send, 
  Phone, 
  Mail, 
  HelpCircle, 
  AlertCircle, 
  CheckCircle2, 
  Clock,
  Package
} from 'lucide-react';
import { supportApi } from '../api/support.js';
import { useLang } from '../context/LanguageContext.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import LoadingSpinner from '../components/LoadingSpinner.jsx';
import styles from './Support.module.css';

export default function Support() {
  const { t } = useLang();

  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);

  // Form State
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('COMPLAINT');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState(null);

  useEffect(() => {
    async function loadTickets() {
      setLoading(true);
      try {
        const res = await supportApi.list();
        const list = res.data?.requests || res.data || [];
        setTickets(list);
      } catch {
        setTickets([]);
      } finally {
        setLoading(false);
      }
    }
    loadTickets();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmittedMessage(null);

    const payload = {
      subject,
      category,
      description,
    };

    try {
      const res = await supportApi.create(payload);
      const newTicket = res.data?.request || res.data;
      setTickets((prev) => [newTicket, ...prev]);
    } catch (err) {
      setSubmittedMessage(err.message || 'Unable to submit this support request. Please try again.');
      return;
    } finally {
      setSubmitting(false);
    }
    setSubmittedMessage('Support request received! Our support agent will contact you shortly.');
    setSubject('');
    setDescription('');
  };

  return (
    <div className={`page ${styles.supportPage}`}>
      <div className="container">
        <div className={styles.header}>
          <h1 className={styles.title}>{t('support')}</h1>
          <p className={styles.subtitle}>
            Have an issue with a trip, baggage, refund, or driver? We are here 24/7 to help.
          </p>
        </div>

        {/* Quick Contact Banners */}
        <div className={styles.hotlineGrid}>
          <div className={`glass-card ${styles.hotlineCard}`}>
            <Phone size={24} className={styles.phoneIcon} />
            <div>
              <span className={styles.hotlineLabel}>Toll-Free Passenger Hotline</span>
              <strong className={styles.hotlineVal}>8200 (Any Ethiopian SIM)</strong>
            </div>
          </div>

          <div className={`glass-card ${styles.hotlineCard}`}>
            <Mail size={24} className={styles.mailIcon} />
            <div>
              <span className={styles.hotlineLabel}>Email Resolution Desk</span>
              <strong className={styles.hotlineVal}>support@teguzh.et</strong>
            </div>
          </div>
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
                <label className={styles.label}>{t('category')}</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className={styles.select}
                >
                  <option value="COMPLAINT">{t('categoryComplaint')}</option>
                  <option value="LOST_PROPERTY">{t('categoryLostProperty')}</option>
                  <option value="REFUND">{t('categoryRefund')}</option>
                  <option value="GENERAL">{t('categoryGeneral')}</option>
                </select>
              </div>

              <div className={styles.inputGroup}>
                <label className={styles.label}>{t('subject')}</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Left bag on bus or trip cancellation refund"
                />
              </div>

              <div className={styles.inputGroup}>
                <label className={styles.label}>{t('description')}</label>
                <textarea
                  required
                  rows={5}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Provide all details, including bus plate number, departure date, seat number, and item description..."
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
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
                      Submitted: {new Date(req.created_at).toLocaleDateString()}
                    </span>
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
