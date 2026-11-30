import { Link } from 'react-router-dom';
import { Bus, Calendar, Armchair, Download, Navigation, Star, QrCode } from 'lucide-react';
import { useLang } from '../context/LanguageContext.jsx';
import { normalizeBooking } from '../api/normalizer.js';
import StatusBadge from './StatusBadge.jsx';
import styles from './BookingCard.module.css';

export default function BookingCard({ booking, onCancelClick, onRateClick, onShowQrClick }) {
  const { t } = useLang();

  if (!booking) return null;

  const bData = normalizeBooking(booking);

  const {
    id,
    reference,
    origin,
    destination,
    departure_time,
    arrival_time,
    departure_date,
    seat_number,
    booking_status,
    total_price,
    company_name,
    plate_number,
    trip_status,
    ticket,
    payment,
    trip_id,
  } = bData;

  const isCompleted = trip_status === 'COMPLETED' || booking_status === 'COMPLETED';
  const isEnRoute = trip_status === 'EN_ROUTE';
  const canCancel = ['PENDING', 'CONFIRMED'].includes(booking_status) && !isCompleted;

  const handleDownloadReceipt = () => {
    const receiptContent = `
=========================================
          TEGUZH (ተጓዥ) RECEIPT
=========================================
Booking Ref: ${reference}
Date: ${departure_date} ${departure_time}
Route: ${origin} -> ${destination}
Seat Number: #${seat_number}
Operator: ${company_name}
Plate No: ${plate_number || 'N/A'}

Total Paid: ${total_price} ETB
Payment Method: ${payment.payment_method || 'CHAPA'}
Status: ${booking_status}

Thank you for traveling with Teguzh!
Support: support@teguzh.et | 8200
=========================================
    `.trim();

    const blob = new Blob([receiptContent], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Teguzh_Receipt_${reference}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={`glass-card ${styles.card}`}>
      {/* Top Bar */}
      <div className={styles.topBar}>
        <div className={styles.refInfo}>
          <span className={styles.refLabel}>{t('bookingReference')}</span>
          <span className={styles.refNumber}>{reference}</span>
        </div>
        <div className={styles.badges}>
          <StatusBadge status={booking_status} size="sm" />
        </div>
      </div>

      {/* Main Trip Information */}
      <div className={styles.content}>
        <div className={styles.routeHeader}>
          <h3 className={styles.routeTitle}>
            {origin} → {destination}
          </h3>
          <span className={styles.operator}>
            {company_name} {plate_number ? `(${plate_number})` : ''}
          </span>
        </div>

        <div className={styles.detailsGrid}>
          <div className={styles.detailItem}>
            <Calendar size={15} />
            <div>
              <span className={styles.detailLabel}>{t('date')}</span>
              <span className={styles.detailValue}>
                {departure_date || 'N/A'} ({departure_time?.slice(0, 5)})
              </span>
            </div>
          </div>

          <div className={styles.detailItem}>
            <Armchair size={15} />
            <div>
              <span className={styles.detailLabel}>{t('seat')}</span>
              <span className={styles.detailValue}>#{seat_number}</span>
            </div>
          </div>

          <div className={styles.detailItem}>
            <Bus size={15} />
            <div>
              <span className={styles.detailLabel}>{t('tripStatus')}</span>
              <span className={styles.detailValue}>{trip_status}</span>
            </div>
          </div>

          <div className={styles.detailItem}>
            <div>
              <span className={styles.detailLabel}>{t('totalPrice')}</span>
              <span className={styles.priceHighlight}>{total_price} {t('etb')}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className={styles.actions}>
        <button
          type="button"
          onClick={handleDownloadReceipt}
          className="btn-secondary"
          style={{ fontSize: 'var(--text-xs)', padding: '6px 12px' }}
        >
          <Download size={14} />
          {t('downloadReceipt')}
        </button>

        {ticket && onShowQrClick && (
          <button
            type="button"
            onClick={() => onShowQrClick(ticket)}
            className="btn-secondary"
            style={{ fontSize: 'var(--text-xs)', padding: '6px 12px' }}
          >
            <QrCode size={14} />
            {t('scanQR')}
          </button>
        )}

        {isEnRoute && (
          <Link
            to={`/tracking/${trip_id || id}`}
            className="btn-primary"
            style={{ fontSize: 'var(--text-xs)', padding: '6px 14px' }}
          >
            <Navigation size={14} />
            {t('trackBus')}
          </Link>
        )}

        {isCompleted && onRateClick && (
          <button
            type="button"
            onClick={() => onRateClick(booking)}
            className="btn-primary"
            style={{ fontSize: 'var(--text-xs)', padding: '6px 14px' }}
          >
            <Star size={14} />
            {t('rateTripTitle')}
          </button>
        )}

        {canCancel && onCancelClick && (
          <button
            type="button"
            onClick={() => onCancelClick(booking)}
            className="btn-ghost"
            style={{ fontSize: 'var(--text-xs)', color: 'var(--danger)', marginLeft: 'auto' }}
          >
            {t('cancelBooking')}
          </button>
        )}
      </div>
    </div>
  );
}
