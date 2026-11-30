import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  MapPin, 
  Calendar, 
  Users, 
  Search, 
  ArrowRight, 
  Navigation, 
  ShieldCheck, 
  Clock, 
  Bus, 
  Sparkles 
} from 'lucide-react';
import { useLang } from '../context/LanguageContext.jsx';
import { routesApi } from '../api/routes.js';
import styles from './Home.module.css';

const CITIES = [
  'Addis Ababa',
  'Hawassa',
  'Bahir Dar',
  'Dire Dawa',
  'Gondar',
  'Jimma',
  'Mekelle',
  'Arba Minch',
  'Dessie',
  'Adama',
];

export default function Home() {
  const { t } = useLang();
  const navigate = useNavigate();

  // Search form state
  const [origin, setOrigin] = useState('Addis Ababa');
  const [destination, setDestination] = useState('Hawassa');
  const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString('en-CA');
  const [date, setDate] = useState(tomorrow);
  const [passengers, setPassengers] = useState(1);
  const [routesList, setRoutesList] = useState([]);
  const [loadingRoutes, setLoadingRoutes] = useState(false);

  useEffect(() => {
    let isMounted = true;
    async function loadPopularRoutes() {
      try {
        setLoadingRoutes(true);
        const res = await routesApi.getPopular();
        if (isMounted && res.data?.routes?.length) {
          setRoutesList(res.data.routes);
        }
      } catch {
        if (isMounted) setRoutesList([]);
      } finally {
        if (isMounted) setLoadingRoutes(false);
      }
    }
    loadPopularRoutes();
    return () => { isMounted = false; };
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    const query = new URLSearchParams({
      origin,
      destination,
      date,
      passengers,
    }).toString();
    navigate(`/search?${query}`);
  };

  const handleQuickRoute = (r) => {
    setOrigin(r.origin);
    setDestination(r.destination);
    const query = new URLSearchParams({
      origin: r.origin,
      destination: r.destination,
      date,
      passengers,
    }).toString();
    navigate(`/search?${query}`);
  };

  return (
    <div className={styles.home}>
      {/* Hero Section */}
      <section className={styles.hero}>
        <div className={styles.heroGlow} />
        <div className={`container ${styles.heroContainer}`}>
          <div className={styles.heroBadge}>
            <Sparkles size={14} />
            <span>Ethiopia's Next-Gen Bus Platform</span>
          </div>

          <h1 className={styles.heroTitle}>
            {t('heroTitle')}{' '}
            <span className={styles.heroTitleGradient}>{t('heroTitleAccent')}</span>
          </h1>

          <p className={styles.heroSubtitle}>{t('heroSubtitle')}</p>

          {/* Search Card */}
          <form className={`glass-card ${styles.searchCard}`} onSubmit={handleSearch}>
            <div className={styles.searchGrid}>
              {/* Origin */}
              <div className={styles.inputGroup}>
                <label className={styles.inputLabel}>
                  <MapPin size={15} />
                  <span>{t('from')}</span>
                </label>
                <select
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  className={styles.select}
                  required
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c} disabled={c === destination}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {/* Destination */}
              <div className={styles.inputGroup}>
                <label className={styles.inputLabel}>
                  <MapPin size={15} />
                  <span>{t('to')}</span>
                </label>
                <select
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  className={styles.select}
                  required
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c} disabled={c === origin}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {/* Date */}
              <div className={styles.inputGroup}>
                <label className={styles.inputLabel}>
                  <Calendar size={15} />
                  <span>{t('date')}</span>
                </label>
                <input
                  type="date"
                  value={date}
                  min={new Date().toLocaleDateString('en-CA')}
                  onChange={(e) => setDate(e.target.value)}
                  className={styles.input}
                  required
                />
              </div>

              {/* Passengers */}
              <div className={styles.inputGroup}>
                <label className={styles.inputLabel}>
                  <Users size={15} />
                  <span>{t('passengers')}</span>
                </label>
                <select
                  value={passengers}
                  onChange={(e) => setPassengers(Number(e.target.value))}
                  className={styles.select}
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'Passenger' : 'Passengers'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button type="submit" className={`btn-primary ${styles.searchSubmitBtn}`}>
              <Search size={18} />
              <span>{t('search')}</span>
            </button>
          </form>

          {/* Quick Metrics */}
          <div className={styles.metricsRow}>
            <div className={styles.metric}>
              <span className={styles.metricValue}>100+</span>
              <span className={styles.metricLabel}>Daily Trips</span>
            </div>
            <div className={styles.metricDivider} />
            <div className={styles.metric}>
              <span className={styles.metricValue}>25+</span>
              <span className={styles.metricLabel}>Major Cities</span>
            </div>
            <div className={styles.metricDivider} />
            <div className={styles.metric}>
              <span className={styles.metricValue}>99.4%</span>
              <span className={styles.metricLabel}>On-Time Rating</span>
            </div>
            <div className={styles.metricDivider} />
            <div className={styles.metric}>
              <span className={styles.metricValue}>15k+</span>
              <span className={styles.metricLabel}>Happy Passengers</span>
            </div>
          </div>
        </div>
      </section>

      {/* Popular Routes Section */}
      <section className={styles.section}>
        <div className="container">
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>{t('popularRoutes')}</h2>
            <p className={styles.sectionSubtitle}>
              Frequently traveled corridors across the Ethiopian national network
            </p>
          </div>

          <div className={styles.routesGrid}>
            {routesList.map((r, i) => (
              <div
                key={r.id || i}
                className={`glass-card ${styles.routeCard}`}
                onClick={() => handleQuickRoute(r)}
                role="button"
                tabIndex={0}
              >
                <div className={styles.routeCities}>
                  <span className={styles.routeFrom}>{r.origin}</span>
                  <ArrowRight size={16} className={styles.routeArrow} />
                  <span className={styles.routeTo}>{r.destination}</span>
                </div>
                <div className={styles.routeMeta}>
                  <span className={styles.routeDuration}>
                    <Clock size={13} />
                    {Math.floor(r.duration / 60)} hrs
                  </span>
                  <span className={styles.routePrice}>
                    from <strong>{r.price} ETB</strong>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className={styles.featuresSection}>
        <div className="container">
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>{t('whyTeguzh')}</h2>
            <p className={styles.sectionSubtitle}>
              Designed specifically for effortless intercity travel in Ethiopia
            </p>
          </div>

          <div className={styles.featuresGrid}>
            <div className={`glass-card ${styles.featureCard}`}>
              <div className={`${styles.featureIconWrap} ${styles.tealGlow}`}>
                <Navigation size={24} />
              </div>
              <h3 className={styles.featureTitle}>{t('featureLiveTracking')}</h3>
              <p className={styles.featureDesc}>{t('featureLiveTrackingDesc')}</p>
            </div>

            <div className={`glass-card ${styles.featureCard}`}>
              <div className={`${styles.featureIconWrap} ${styles.amberGlow}`}>
                <ShieldCheck size={24} />
              </div>
              <h3 className={styles.featureTitle}>{t('featureSecureBooking')}</h3>
              <p className={styles.featureDesc}>{t('featureSecureBookingDesc')}</p>
            </div>

            <div className={`glass-card ${styles.featureCard}`}>
              <div className={`${styles.featureIconWrap} ${styles.purpleGlow}`}>
                <Bus size={24} />
              </div>
              <h3 className={styles.featureTitle}>{t('featureMultiCompany')}</h3>
              <p className={styles.featureDesc}>{t('featureMultiCompanyDesc')}</p>
            </div>

            <div className={`glass-card ${styles.featureCard}`}>
              <div className={`${styles.featureIconWrap} ${styles.tealGlow}`}>
                <Clock size={24} />
              </div>
              <h3 className={styles.featureTitle}>{t('featureSupport')}</h3>
              <p className={styles.featureDesc}>{t('featureSupportDesc')}</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
