import { useState, useEffect } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { 
  CheckCircle, 
  Clock, 
  CreditCard, 
  ArrowLeft, 
  Download, 
  Ticket, 
  ShieldCheck,
  AlertCircle
} from 'lucide-react';
import { bookingsApi } from '../api/bookings.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLang } from '../context/LanguageContext.jsx';
import styles from './BookingConfirmation.module.css';

export default function BookingConfirmation() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useLang();

  let draft = location.state;
  if (!draft?.trip) {
    try {
      draft = JSON.parse(sessionStorage.getItem('teguzh_pending_booking') || 'null');
    } catch {
      draft = null;
    }
  }
  const trip = draft?.trip || null;
  const selectedSeats = draft?.selectedSeats || [];
  const totalPrice = draft?.totalPrice || (trip?.price || 0) * selectedSeats.length;

  // Passenger details
  const [passengerName, setPassengerName] = useState(user?.full_name || '');
  const [passengerPhone, setPassengerPhone] = useState(user?.phone || '');
  const [passengerEmail, setPassengerEmail] = useState(user?.email || '');
  const [paymentMethod] = useState('CHAPA');

  // Timer countdown: 15 minutes = 900 seconds
  const [timeLeft, setTimeLeft] = useState(900);
  const [processing, setProcessing] = useState(false);
  const confirmedBooking = null;
  const [createdBooking, setCreatedBooking] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (confirmedBooking) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [confirmedBooking]);

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const handleConfirmAndPay = async (e) => {
    e.preventDefault();
    setProcessing(true);
    setError(null);

    try {
      const bookingData = createdBooking || (await bookingsApi.create({
        trip_id: trip.id,
        seat_numbers: selectedSeats,
        payment_method: paymentMethod,
        idempotency_key: `passenger-${trip.id}-${[...selectedSeats].sort((a, b) => a - b).join('-')}`,
      })).data?.booking;
      setCreatedBooking(bookingData);

      const paymentRes = await bookingsApi.processPayment(bookingData.id, {
        payment_method: paymentMethod,
        return_url: `${window.location.origin}/my-bookings`,
      });
      const payment = paymentRes.data || paymentRes;
      if (payment.checkout_url) {
        sessionStorage.removeItem('teguzh_pending_booking');
        window.location.assign(payment.checkout_url);
        return;
      }
      throw new Error('The payment provider did not return a checkout URL.');
    } catch (err) {
      setError(err.message || 'Unable to start payment. Your reservation remains pending while it is within the hold window.');
    } finally {
      setProcessing(false);
    }
  };

  const handleDownloadReceipt = () => {
    const ref = confirmedBooking?.reference || createdBooking?.reference || 'Teguzh';
    const text = `
=========================================
          TEGUZH (ተጓዥ) RECEIPT
=========================================
Booking Reference: ${ref}
Passenger: ${passengerName} (${passengerPhone})
Trip: ${trip?.origin} -> ${trip?.destination}
Date: ${trip?.departure_date} at ${trip?.departure_time}
Seats: ${selectedSeats.join(', ')}
Total: ${totalPrice} ETB
Payment Method: ${paymentMethod}
Status: ${confirmedBooking?.booking_status || createdBooking?.booking_status || 'PENDING'}

Thank you for traveling with Teguzh!
Customer Support: support@teguzh.et | 8200
=========================================
    `.trim();

    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Teguzh_Receipt_${ref}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // SUCCESS CONFIRMATION VIEW
  if (confirmedBooking) {
    return (
      <div className={`page ${styles.confirmPage}`}>
        <div className="container">
          <div className={`glass-card ${styles.successCard}`}>
            <div className={styles.successIcon}>
              <CheckCircle size={44} />
            </div>

            <h1 className={styles.successTitle}>{confirmedBooking?.booking_status === 'PENDING' ? 'Reservation created' : t('bookingConfirmed')}</h1>
            <p className={styles.successSubtitle}>
              Your reservation is confirmed only after payment verification. Check My Bookings for the latest status.
            </p>

            <div className={styles.refBox}>
              <span className={styles.refBoxLabel}>{t('bookingReference')}</span>
              <span className={styles.refBoxCode}>{confirmedBooking.reference}</span>
            </div>

            {/* Trip Details in Receipt Card */}
            <div className={styles.receiptSummary}>
              <div className={styles.receiptRow}>
                <span>{t('route')}</span>
                <strong>
                  {trip?.origin} → {trip?.destination}
                </strong>
              </div>
              <div className={styles.receiptRow}>
                <span>{t('date')}</span>
                <span>{trip?.departure_date} ({trip?.departure_time?.slice(0, 5)})</span>
              </div>
              <div className={styles.receiptRow}>
                <span>{t('seats')}</span>
                <strong>#{selectedSeats.join(', #')}</strong>
              </div>
              <div className={styles.receiptRow}>
                <span>{t('totalPrice')}</span>
                <strong className={styles.receiptTotal}>{totalPrice} {t('etb')}</strong>
              </div>
            </div>

            {/* Action Buttons */}
            <div className={styles.successActions}>
              <button
                type="button"
                onClick={handleDownloadReceipt}
                className="btn-secondary"
              >
                <Download size={16} />
                <span>{t('downloadReceipt')}</span>
              </button>

              <Link to="/my-bookings" className="btn-primary">
                <Ticket size={16} />
                  <span>View booking</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // CHECKOUT & PAYMENT FORM VIEW
  if (!trip || selectedSeats.length === 0) {
    return (
      <div className={`page ${styles.confirmPage}`}>
        <div className="container">
          <div className={`glass-card ${styles.successCard}`}>
            <h1 className={styles.successTitle}>Booking details are missing</h1>
            <p className={styles.successSubtitle}>Select a trip and seats before continuing to checkout.</p>
            <Link to="/" className="btn-primary">Search trips</Link>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className={`page ${styles.confirmPage}`}>
      <div className="container">
        {/* Top Header */}
        <div className={styles.topBar}>
          <button type="button" onClick={() => navigate(-1)} className={styles.backBtn}>
            <ArrowLeft size={18} />
            <span>{t('back')}</span>
          </button>

          <div className={styles.holdTimer}>
            <Clock size={16} />
            <span>
              Seats held for: <strong>{formatTimer(timeLeft)}</strong>
            </span>
          </div>
        </div>

        <form onSubmit={handleConfirmAndPay} className={styles.checkoutGrid}>
          {/* Left Form: Passenger info & Payment */}
          <div className={styles.formCol}>
            {/* Passenger Info */}
            <div className={`glass-card ${styles.card}`}>
              <h2 className={styles.cardHeading}>Passenger Information</h2>
              <div className={styles.formFields}>
                <div className={styles.inputGroup}>
                  <label className={styles.label}>{t('fullName')}</label>
                  <input
                    type="text"
                    required
                    value={passengerName}
                    onChange={(e) => setPassengerName(e.target.value)}
                    placeholder="Enter full name"
                  />
                </div>

                <div className={styles.inputGroup}>
                  <label className={styles.label}>{t('phone')}</label>
                  <input
                    type="tel"
                    required
                    value={passengerPhone}
                    onChange={(e) => setPassengerPhone(e.target.value)}
                    placeholder="+251 9..."
                  />
                </div>

                <div className={styles.inputGroup}>
                  <label className={styles.label}>{t('email')}</label>
                  <input
                    type="email"
                    required
                    value={passengerEmail}
                    onChange={(e) => setPassengerEmail(e.target.value)}
                    placeholder="name@example.com"
                  />
                </div>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div className={`glass-card ${styles.card}`}>
              <h2 className={styles.cardHeading}>{t('paymentMethod')}</h2>
              
              <div className={styles.paymentMethods}>
                <label
                  className={`${styles.paymentOption} ${styles.paymentSelected}`}
                >
                  <input
                    type="radio"
                    name="payment"
                    value="CHAPA"
                    checked={paymentMethod === 'CHAPA'}
                    readOnly
                  />
                  <div className={styles.payIconWrap}>
                    <CreditCard size={22} className={styles.chapaIcon} />
                  </div>
                  <div className={styles.payTextWrap}>
                    <span className={styles.payTitle}>Chapa (Cards & Banks)</span>
                    <span className={styles.paySub}>Visa, Mastercard & Local Bank accounts</span>
                  </div>
                </label>

              </div>
            </div>
          </div>

          {/* Right Summary Aside */}
          <aside className={`glass-card ${styles.summaryAside}`}>
            <h3 className={styles.asideTitle}>{t('bookingSummary')}</h3>

            <div className={styles.asideList}>
              <div className={styles.asideRow}>
                <span>{t('route')}</span>
                <strong>
                  {trip?.origin} → {trip?.destination}
                </strong>
              </div>

              <div className={styles.asideRow}>
                <span>{t('date')}</span>
                <span>{trip?.departure_date}</span>
              </div>

              <div className={styles.asideRow}>
                <span>{t('departureTime')}</span>
                <span>{trip?.departure_time?.slice(0, 5)}</span>
              </div>

              <div className={styles.asideRow}>
                <span>Selected Seats</span>
                <strong className={styles.seatPill}>
                  #{selectedSeats.join(', #')}
                </strong>
              </div>

              <div className={styles.asideDivider} />

              <div className={styles.asideTotalRow}>
                <span>{t('totalPrice')}</span>
                <span className={styles.asideTotalAmount}>
                  {totalPrice} <span>{t('etb')}</span>
                </span>
              </div>
            </div>

            <div className={styles.trustBanner}>
              <ShieldCheck size={18} />
              <span>256-bit encrypted secure checkout</span>
            </div>

            {error && <div className={styles.errorBox}><AlertCircle size={16} /><span>{error}</span></div>}

            <button
              type="submit"
              disabled={processing || timeLeft === 0}
              className={`btn-primary ${styles.confirmBtn}`}
            >
              {processing ? 'Starting secure checkout...' : createdBooking ? 'Retry payment' : t('confirmBooking')}
            </button>
          </aside>
        </form>
      </div>
    </div>
  );
}
