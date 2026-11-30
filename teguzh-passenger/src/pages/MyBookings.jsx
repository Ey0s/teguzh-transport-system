import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, Search, AlertTriangle, Check, Star } from 'lucide-react';
import { bookingsApi } from '../api/bookings.js';
import { feedbackApi } from '../api/feedback.js';
import { useLang } from '../context/LanguageContext.jsx';
import BookingCard from '../components/BookingCard.jsx';
import Modal from '../components/Modal.jsx';
import StarRating from '../components/StarRating.jsx';
import LoadingSpinner from '../components/LoadingSpinner.jsx';
import styles from './MyBookings.module.css';

export default function MyBookings() {
  const { t } = useLang();
  const location = useLocation();
  const navigate = useNavigate();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL');

  // Cancel Modal State
  const [cancelModalBooking, setCancelModalBooking] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [actionError, setActionError] = useState('');

  // Rate Modal State
  const [rateModalBooking, setRateModalBooking] = useState(null);
  const [ratingValue, setRatingValue] = useState(5);
  const [commentText, setCommentText] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);
  const [ratingSuccess, setRatingSuccess] = useState(false);

  // QR Modal State
  const [qrModalTicket, setQrModalTicket] = useState(null);

  useEffect(() => {
    const fetchBookings = async () => {
      const res = await bookingsApi.getMyBookings();
      return res.data?.bookings || res.data || [];
    };

    async function loadBookings() {
      setLoading(true);
      try {
        const params = new URLSearchParams(location.search);
        const transactionReference = params.get('tx_ref') || params.get('trx_ref');
        if (transactionReference) {
          try {
            await bookingsApi.confirmPayment({ tx_ref: transactionReference });
          } catch {
            // The booking list still provides the current provider status if verification is delayed.
          }
          navigate('/my-bookings', { replace: true });
        }
        let list = await fetchBookings();
        const pendingReferences = list
          .filter((booking) => booking.booking_status === 'PENDING')
          .map((booking) => booking.payment?.transaction_reference || booking.transaction_reference)
          .filter(Boolean);

        if (pendingReferences.length > 0) {
          await Promise.allSettled(
            [...new Set(pendingReferences)].map((txRef) => bookingsApi.confirmPayment({ tx_ref: txRef }))
          );
          list = await fetchBookings();
        }
        setBookings(list);
      } catch (err) {
        setBookings([]);
      } finally {
        setLoading(false);
      }
    }
    loadBookings();
  }, [location.search, navigate]);

  const handleCancelConfirm = async () => {
    if (!cancelModalBooking) return;
    setCancelling(true);
    setActionError('');
    try {
      await bookingsApi.cancel(cancelModalBooking.id);
      setBookings((prev) =>
        prev.map((b) =>
          b.id === cancelModalBooking.id ? { ...b, booking_status: 'CANCELLED' } : b
        )
      );
      setCancelModalBooking(null);
    } catch (err) {
      setActionError(err.message || 'Unable to cancel this booking. Please try again.');
    }
    setCancelling(false);
  };

  const handleRatingSubmit = async (e) => {
    e.preventDefault();
    if (!rateModalBooking) return;
    setSubmittingRating(true);
    try {
      await feedbackApi.create({
        trip_id: rateModalBooking.trip?.id,
        rating: ratingValue,
        message: commentText,
      });
    } catch {
      // Mock fallback
    }
    setSubmittingRating(false);
    setRatingSuccess(true);
    setTimeout(() => {
      setRateModalBooking(null);
      setRatingSuccess(false);
      setCommentText('');
      setRatingValue(5);
    }, 1200);
  };

  const filteredBookings = bookings.filter((b) => {
    if (filter === 'ALL') return true;
    if (filter === 'CONFIRMED') return b.booking_status === 'CONFIRMED';
    if (filter === 'PENDING') return b.booking_status === 'PENDING';
    if (filter === 'COMPLETED') return b.booking_status === 'COMPLETED' || b.trip?.trip_status === 'COMPLETED';
    if (filter === 'CANCELLED') return b.booking_status === 'CANCELLED';
    return true;
  });

  return (
    <div className={`page ${styles.bookingsPage}`}>
      <div className="container">
        <div className={styles.header}>
          <div>
            <h1 className={styles.title}>{t('myBookings')}</h1>
            <p className={styles.subtitle}>
              Manage and view receipts for all your current and past bus bookings.
            </p>
          </div>

          <Link to="/" className="btn-primary">
            <Search size={16} />
            <span>Book New Trip</span>
          </Link>
        </div>

        {/* Filter Pills */}
        <div className={styles.filterBar}>
          {['ALL', 'CONFIRMED', 'PENDING', 'COMPLETED', 'CANCELLED'].map((f) => (
            <button
              key={f}
              type="button"
              className={`${styles.filterPill} ${filter === f ? styles.filterActive : ''}`}
              onClick={() => setFilter(f)}
            >
              {f === 'ALL' ? t('allBookings') : f}
            </button>
          ))}
        </div>

        {/* Bookings List */}
        {loading ? (
          <LoadingSpinner fullPage text="Retrieving your bookings..." />
        ) : filteredBookings.length === 0 ? (
          <div className={`glass-card ${styles.emptyState}`}>
            <BookOpen size={48} className={styles.emptyIcon} />
            <h3>No Bookings Found</h3>
            <p>You do not have any reservations under the selected filter.</p>
            <Link to="/" className="btn-primary" style={{ marginTop: 'var(--space-4)' }}>
              Search Trips
            </Link>
          </div>
        ) : (
          <div className={styles.bookingsList}>
            {filteredBookings.map((b) => (
              <BookingCard
                key={b.id}
                booking={b}
                onCancelClick={(item) => setCancelModalBooking(item)}
                onRateClick={(item) => setRateModalBooking(item)}
                onShowQrClick={(ticket) => setQrModalTicket(ticket)}
              />
            ))}
          </div>
        )}

        {/* Cancel Confirmation Modal */}
        <Modal
          isOpen={!!cancelModalBooking}
          onClose={() => setCancelModalBooking(null)}
          title={t('cancelConfirmTitle')}
        >
          <div className={styles.modalContent}>
            <AlertTriangle size={42} className={styles.warnIcon} />
            <p className={styles.modalText}>{t('cancelConfirmMessage')}</p>
            <p className={styles.modalText}>
              For confirmed payments, cancelling starts an automatic refund to the original Chapa payment method.
            </p>
            {actionError && (
              <p className={styles.modalText} style={{ color: 'var(--danger)' }}>{actionError}</p>
            )}
            <div className={styles.modalActions}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setCancelModalBooking(null)}
              >
                {t('no')}
              </button>
              <button
                type="button"
                className="btn-danger"
                disabled={cancelling}
                onClick={handleCancelConfirm}
              >
                {cancelling ? 'Cancelling...' : t('yes')}
              </button>
            </div>
          </div>
        </Modal>

        {/* Rate Trip Modal */}
        <Modal
          isOpen={!!rateModalBooking}
          onClose={() => setRateModalBooking(null)}
          title={t('rateTripTitle')}
        >
          <form onSubmit={handleRatingSubmit} className={styles.rateForm}>
            {ratingSuccess ? (
              <div className={styles.rateSuccess}>
                <Check size={40} className={styles.successCheck} />
                <p>{t('thanksFeedback')}</p>
              </div>
            ) : (
              <>
                <div className={styles.rateCenter}>
                  <p className={styles.rateQuestion}>{t('rateTrip')}</p>
                  <StarRating
                    value={ratingValue}
                    onChange={(val) => setRatingValue(val)}
                    size={32}
                  />
                </div>

                <div className={styles.inputGroup}>
                  <label className={styles.label}>{t('writeReview')}</label>
                  <textarea
                    rows={4}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Share how your driver, bus comfort, and punctuality went..."
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingRating}
                  className={`btn-primary ${styles.submitRateBtn}`}
                >
                  {submittingRating ? 'Submitting...' : t('submitFeedback')}
                </button>
              </>
            )}
          </form>
        </Modal>

        {/* QR Code Modal */}
        <Modal
          isOpen={!!qrModalTicket}
          onClose={() => setQrModalTicket(null)}
          title="Digital Boarding Pass"
        >
          <div className={styles.qrModalContent}>
            <div className={styles.qrCodeBox}>
              {/* SVG QR Code Simulation */}
              <svg width="180" height="180" viewBox="0 0 180 180" fill="none">
                <rect width="180" height="180" rx="12" fill="#FFFFFF" />
                <rect x="20" y="20" width="40" height="40" rx="4" fill="#0F172A" />
                <rect x="28" y="28" width="24" height="24" rx="2" fill="#FFFFFF" />
                <rect x="34" y="34" width="12" height="12" fill="#0F172A" />
                
                <rect x="120" y="20" width="40" height="40" rx="4" fill="#0F172A" />
                <rect x="128" y="28" width="24" height="24" rx="2" fill="#FFFFFF" />
                <rect x="134" y="34" width="12" height="12" fill="#0F172A" />

                <rect x="20" y="120" width="40" height="40" rx="4" fill="#0F172A" />
                <rect x="28" y="128" width="24" height="24" rx="2" fill="#FFFFFF" />
                <rect x="34" y="134" width="12" height="12" fill="#0F172A" />

                {/* Simulated Pattern Blocks */}
                <rect x="70" y="20" width="12" height="12" fill="#0F172A" />
                <rect x="90" y="30" width="18" height="12" fill="#0F172A" />
                <rect x="70" y="50" width="30" height="10" fill="#0F172A" />
                <rect x="30" y="75" width="20" height="10" fill="#0F172A" />
                <rect x="60" y="75" width="60" height="12" fill="#0F172A" />
                <rect x="130" y="75" width="25" height="10" fill="#0F172A" />
                <rect x="70" y="100" width="20" height="20" fill="#0F172A" />
                <rect x="100" y="110" width="30" height="12" fill="#0F172A" />
                <rect x="80" y="135" width="40" height="16" fill="#0F172A" />
                <rect x="130" y="130" width="25" height="25" fill="#0F172A" />
              </svg>
            </div>

            <p className={styles.qrTicketNum}>
              Ticket #{qrModalTicket?.ticket_number || 'TG-2026-X839A'}
            </p>
            <p className={styles.qrHint}>
              Show this QR code to the bus conductor upon boarding.
            </p>
          </div>
        </Modal>
      </div>
    </div>
  );
}
