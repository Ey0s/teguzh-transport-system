import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { 
  ArrowLeft, 
  Bus, 
  Clock, 
  MapPin, 
  Calendar, 
  Navigation, 
  Info,
  CheckCircle2
} from 'lucide-react';
import { tripsApi } from '../api/trips.js';
import { useLang } from '../context/LanguageContext.jsx';
import { normalizeTrip, normalizeSeatMap } from '../api/normalizer.js';
import SeatPicker from '../components/SeatPicker.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import LoadingSpinner from '../components/LoadingSpinner.jsx';
import styles from './TripDetail.module.css';

export default function TripDetail() {
  const { tripId } = useParams();
  const navigate = useNavigate();
  const { t } = useLang();

  const [trip, setTrip] = useState(null);
  const [seatMap, setSeatMap] = useState(null);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [boardingCity, setBoardingCity] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadTripData() {
      setLoading(true);
      try {
        const [tripRes, seatRes] = await Promise.all([
          tripsApi.getDetails(tripId),
          tripsApi.getSeatMap(tripId),
        ]);
        setTrip(normalizeTrip(tripRes.data?.trip || tripRes.data));
        setSeatMap(normalizeSeatMap(seatRes.data?.seatMap || seatRes.data));
      } catch (err) {
        setTrip(null);
        setSeatMap(null);
      } finally {
        setLoading(false);
      }
    }
    loadTripData();
  }, [tripId]);

  const handleSeatToggle = (seatNumber) => {
    setSelectedSeats((prev) => {
      if (prev.includes(seatNumber)) {
        return prev.filter((s) => s !== seatNumber);
      }
      return [...prev, seatNumber];
    });
  };

  const handleProceedToBooking = () => {
    if (selectedSeats.length === 0 || !boardingCity.trim() || !trip) return;
    const price = trip.price || 450;
    const totalPrice = selectedSeats.length * price;
    const bookingDraft = { trip, selectedSeats, totalPrice, boardingCity: boardingCity.trim() };
    sessionStorage.setItem('teguzh_pending_booking', JSON.stringify(bookingDraft));
    navigate('/booking/confirm', { state: bookingDraft });
  };

  if (loading) {
    return <LoadingSpinner fullPage text={t('loadingTripDetails')} />;
  }

  if (!trip) {
    return (
      <div className={`page ${styles.notFound}`}>
        <div className="container">
          <h2>{t('tripNotFound')}</h2>
          <Link to="/" className="btn-primary" style={{ marginTop: 'var(--space-4)' }}>
            {t('home')}
          </Link>
        </div>
      </div>
    );
  }

  const {
    id,
    origin,
    destination,
    departure_time,
    arrival_time,
    price,
    departure_date,
    estimated_duration,
    plate_number,
    company_name,
    trip_status,
  } = trip;

  const totalPrice = selectedSeats.length * price;
  const isEnRoute = trip_status === 'EN_ROUTE';

  return (
    <div className={`page ${styles.detailPage}`}>
      <div className="container">
        {/* Navigation Bar */}
        <div className={styles.topBar}>
          <button type="button" onClick={() => navigate(-1)} className={styles.backBtn}>
            <ArrowLeft size={18} />
            <span>{t('back')}</span>
          </button>
          <div className={styles.topRight}>
            <StatusBadge status={trip_status} size="md" />
            {isEnRoute && (
              <Link to={`/tracking/${id}`} className={`btn-secondary ${styles.trackBtn}`}>
                <Navigation size={15} />
                <span>{t('liveTracking')}</span>
              </Link>
            )}
          </div>
        </div>

        {/* Hero Card with Route Overview */}
        <div className={`glass-card ${styles.heroCard}`}>
          <div className={styles.routeHeader}>
            <div className={styles.cityPair}>
              <h1>{origin}</h1>
              <span className={styles.routeArrow}>→</span>
              <h1>{destination}</h1>
            </div>
            <div className={styles.companyBadge}>
              <Bus size={18} />
              <span>{company_name}</span>
              <span className={styles.busPlate}>({plate_number})</span>
            </div>
          </div>

          <div className={styles.statsStrip}>
            <div className={styles.statBox}>
              <Calendar size={18} className={styles.statIcon} />
              <div>
                <span className={styles.statLabel}>{t('date')}</span>
                <span className={styles.statValue}>{departure_date}</span>
              </div>
            </div>

            <div className={styles.statBox}>
              <Clock size={18} className={styles.statIcon} />
              <div>
                <span className={styles.statLabel}>{t('departureTime')}</span>
                <span className={styles.statValue}>{departure_time?.slice(0, 5)}</span>
              </div>
            </div>

            <div className={styles.statBox}>
              <Clock size={18} className={styles.statIcon} />
              <div>
                <span className={styles.statLabel}>{t('arrivalTime')}</span>
                <span className={styles.statValue}>{arrival_time?.slice(0, 5)}</span>
              </div>
            </div>

            <div className={styles.statBox}>
              <MapPin size={18} className={styles.statIcon} />
              <div>
                <span className={styles.statLabel}>{t('duration')}</span>
                <span className={styles.statValue}>
                  {Math.floor(estimated_duration / 60)} {t('hrs')} {estimated_duration % 60} {t('min')}
                </span>
              </div>
            </div>

            <div className={styles.statBox}>
              <div>
                <span className={styles.statLabel}>{t('price')}</span>
                <span className={styles.priceValue}>
                  {price} <small>{t('etb')}</small>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Main Grid: Seat Picker + Order Summary */}
        <div className={styles.layoutGrid}>
          {/* Seat Picker Section */}
          <div className={`glass-card ${styles.seatSection}`}>
            <div className={styles.sectionTitleRow}>
              <div>
                <h2 className={styles.sectionHeading}>{t('selectYourSeats')}</h2>
                <p className={styles.sectionDesc}>
                  {t('seatLayoutInstruction')}
                </p>
              </div>
            </div>

            <SeatPicker
              seatMap={seatMap}
              selectedSeats={selectedSeats}
              onSeatToggle={handleSeatToggle}
              maxSeats={4}
            />
          </div>

          {/* Checkout / Summary Aside */}
          <aside className={`glass-card ${styles.summaryCard}`}>
            <h3 className={styles.summaryTitle}>{t('bookingSummary')}</h3>

            <div className={styles.summaryList}>
              <div className={styles.summaryRow}>
                <span>{t('route')}</span>
                <strong>
                  {origin} → {destination}
                </strong>
              </div>

              <div className={styles.boardingCityField}>
                <label htmlFor="boarding-city">{t('boardingCity')}</label>
                <input
                  id="boarding-city"
                  type="text"
                  autoComplete="address-level2"
                  maxLength={150}
                  value={boardingCity}
                  onChange={(event) => setBoardingCity(event.target.value)}
                  placeholder={t('boardingCityPlaceholder')}
                  required
                />
                <p>{t('boardingCityHelp')}</p>
              </div>

              <div className={styles.summaryRow}>
                <span>{t('date')}</span>
                <span>{departure_date}</span>
              </div>

              <div className={styles.summaryRow}>
                <span>{t('departureTime')}</span>
                <span>{departure_time?.slice(0, 5)}</span>
              </div>

              <div className={styles.summaryRow}>
                <span>{t('pricePerSeat')}</span>
                <span>{price} {t('etb')}</span>
              </div>

              <div className={styles.summaryRow}>
                <span>{t('seats')}</span>
                <strong className={styles.highlightSeats}>
                  {selectedSeats.length > 0 ? selectedSeats.sort((a,b)=>a-b).join(', ') : t('none')}
                </strong>
              </div>

              <div className={styles.divider} />

              <div className={styles.totalRow}>
                <span>{t('totalPrice')}</span>
                <span className={styles.totalAmount}>
                  {totalPrice} <span>{t('etb')}</span>
                </span>
              </div>
            </div>

            {/* Information Notice */}
            <div className={styles.infoNotice}>
              <Info size={16} />
              <span>
                {t('seatsHeldNotice')}
              </span>
            </div>

            <button
              type="button"
              disabled={selectedSeats.length === 0 || !boardingCity.trim()}
              onClick={handleProceedToBooking}
              className={`btn-primary ${styles.proceedBtn}`}
            >
              <CheckCircle2 size={18} />
              <span>{t('continueToBooking')}</span>
            </button>

            {(selectedSeats.length === 0 || !boardingCity.trim()) && (
              <p className={styles.hintText}>
                {selectedSeats.length === 0 ? t('selectAtLeastOneSeat') : t('enterBoardingCity')}
              </p>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
