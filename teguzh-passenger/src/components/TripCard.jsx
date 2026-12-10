import { Link } from 'react-router-dom';
import { Bus, Clock, Calendar, ArrowRight, Users } from 'lucide-react';
import { useLang } from '../context/LanguageContext.jsx';
import { normalizeTrip } from '../api/normalizer.js';
import StatusBadge from './StatusBadge.jsx';
import styles from './TripCard.module.css';

export default function TripCard({ trip }) {
  const { t } = useLang();

  if (!trip) return null;

  const tData = normalizeTrip(trip);

  const {
    id,
    origin,
    destination,
    departure_time,
    arrival_time,
    price,
    departure_date,
    estimated_duration,
    distance,
    company_name,
    bus_type,
    available_seats,
    trip_status,
  } = tData;

  const formatDuration = (mins) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}${t('hrs')} ${m > 0 ? `${m}${t('min')}` : ''}`;
  };

  const formatTime = (timeStr) => {
    if (!timeStr) return '';
    return timeStr.slice(0, 5); // '06:00'
  };

  return (
    <div className={`glass-card ${styles.card}`}>
      {/* Top Header */}
      <div className={styles.header}>
        <div className={styles.companyInfo}>
          <div className={styles.companyIcon}>
            <Bus size={18} />
          </div>
          <div>
            <h4 className={styles.companyName}>{company_name}</h4>
            <span className={styles.busType}>{bus_type}</span>
          </div>
        </div>
        <StatusBadge status={trip_status} size="sm" />
      </div>

      {/* Route & Times */}
      <div className={styles.routeSection}>
        <div className={styles.timeBlock}>
          <span className={styles.time}>{formatTime(departure_time)}</span>
          <span className={styles.city}>{origin}</span>
        </div>

        <div className={styles.timeline}>
          <span className={styles.duration}>{formatDuration(estimated_duration)}</span>
          <div className={styles.timelineVisual}>
            <div className={styles.dot} />
            <div className={styles.line} />
            <ArrowRight size={14} className={styles.arrow} />
            <div className={styles.dot} />
          </div>
          <span className={styles.distance}>{distance ? `${distance} ${t('km')}` : t('direct')}</span>
        </div>

        <div className={styles.timeBlock}>
          <span className={styles.time}>{formatTime(arrival_time)}</span>
          <span className={styles.city}>{destination}</span>
        </div>
      </div>

      {/* Footer Info */}
      <div className={styles.footer}>
        <div className={styles.metaCol}>
          <div className={styles.seatsLeft}>
            <Users size={14} />
            <span>
              <strong>{available_seats}</strong> {t('seatsAvailable')}
            </span>
          </div>
          {departure_date && (
            <div className={styles.depDate}>
              <Calendar size={14} />
              <span>{departure_date}</span>
            </div>
          )}
        </div>

        <div className={styles.actionCol}>
          <div className={styles.priceWrap}>
            <span className={styles.priceAmount}>{price}</span>
            <span className={styles.priceCurrency}>{t('etb')}</span>
          </div>
          <Link to={`/trips/${id}`} className="btn-primary">
            {t('selectTrip')}
          </Link>
        </div>
      </div>
    </div>
  );
}
