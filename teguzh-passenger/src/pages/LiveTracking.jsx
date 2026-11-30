import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { 
  Navigation, 
  Clock, 
  MapPin, 
  Bus, 
  AlertTriangle, 
  ArrowLeft, 
  CheckCircle,
  Phone,
  ShieldAlert,
  Compass,
  Lock,
  Layers,
  Sparkles
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, Polyline } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { tripsApi } from '../api/trips.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLang } from '../context/LanguageContext.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import styles from './LiveTracking.module.css';

// Custom bus marker icon
const busIcon = new L.DivIcon({
  className: 'custom-bus-pin',
  html: `
    <div style="
      width: 42px; 
      height: 42px; 
      background: #F59E0B; 
      border: 3px solid #FFFFFF; 
      border-radius: 50%; 
      display: flex; 
      align-items: center; 
      justify-content: center;
      box-shadow: 0 0 20px rgba(245, 158, 11, 0.9), 0 4px 12px rgba(0,0,0,0.6);
      color: #0F172A;
    ">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M8 6v6"></path>
        <path d="M15 6v6"></path>
        <path d="M2 12h19.6"></path>
        <path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4C2.9 6 1.9 6.8 1.6 7.8l-1.4 5c-.1.4-.2.8-.2 1.2 0 .4.1.8.2 1.2.3 1.1.8 2.8.8 2.8h3"></path>
        <circle cx="7" cy="18" r="2"></circle>
        <path d="M9 18h5"></path>
        <circle cx="16" cy="18" r="2"></circle>
      </svg>
    </div>
  `,
  iconSize: [42, 42],
  iconAnchor: [21, 21],
});

// Stop pin
const stopIcon = new L.DivIcon({
  className: 'custom-stop-pin',
  html: `<div style="width: 14px; height: 14px; background: #0D9488; border: 2px solid #fff; border-radius: 50%; box-shadow: 0 0 8px rgba(13, 148, 136, 0.8);"></div>`,
  iconSize: [14, 14],
  iconAnchor: [7, 7],
});

// Waypoint coordinates for Ethiopian corridors
const ROUTE_WAYPOINTS = {
  Hawassa: [
    { name: 'Addis Ababa (Autobus Tera)', lat: 9.0300, lng: 38.7400, time: '06:00 AM', passed: true },
    { name: 'Bishoftu (Debre Zeyit)', lat: 8.7500, lng: 38.9800, time: '07:15 AM', passed: true },
    { name: 'Mojo Junction', lat: 8.5900, lng: 39.1200, time: '08:00 AM', passed: true },
    { name: 'Batu (Ziway Rest Stop)', lat: 7.9300, lng: 38.7100, time: '09:15 AM', passed: false, currentNext: true },
    { name: 'Shashamane', lat: 7.2000, lng: 38.6000, time: '10:45 AM', passed: false },
    { name: 'Hawassa Terminal', lat: 7.0500, lng: 38.4700, time: '11:30 AM', passed: false },
  ],
  'Bahir Dar': [
    { name: 'Addis Ababa (Meskel Sq)', lat: 9.0100, lng: 38.7600, time: '05:00 AM', passed: true },
    { name: 'Sululta Pass', lat: 9.1800, lng: 38.7500, time: '06:00 AM', passed: true },
    { name: 'Dejen / Blue Nile Gorge', lat: 10.1600, lng: 38.1400, time: '09:30 AM', passed: false, currentNext: true },
    { name: 'Debre Markos', lat: 10.3300, lng: 37.7300, time: '11:15 AM', passed: false },
    { name: 'Bahir Dar Central Hub', lat: 11.5900, lng: 37.3900, time: '02:00 PM', passed: false },
  ],
  'Dire Dawa': [
    { name: 'Addis Ababa (Kality)', lat: 8.9200, lng: 38.7700, time: '06:30 AM', passed: true },
    { name: 'Adama Express Gate', lat: 8.5400, lng: 39.2700, time: '07:45 AM', passed: true },
    { name: 'Awash Junction', lat: 8.9800, lng: 40.1700, time: '10:00 AM', passed: false, currentNext: true },
    { name: 'Dire Dawa Station', lat: 9.5900, lng: 41.8600, time: '02:30 PM', passed: false },
  ],
  default: [
    { name: 'Origin Terminal', lat: 9.0300, lng: 38.7400, time: '06:00 AM', passed: true },
    { name: 'Midway Highway Stop', lat: 8.5000, lng: 38.9000, time: '08:30 AM', passed: false, currentNext: true },
    { name: 'Destination Hub', lat: 7.0500, lng: 38.4700, time: '11:30 AM', passed: false },
  ]
};

export default function LiveTracking() {
  const { tripId } = useParams();
  const navigate = useNavigate();
  const { t } = useLang();
  const { user, isAuthenticated, loading: authLoading } = useAuth();

  const [trackableTrips, setTrackableTrips] = useState([]);
  const [selectedTripId, setSelectedTripId] = useState(tripId || '');
  const [tracking, setTracking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState(null);

  // Live telemetry state
  const [busPos, setBusPos] = useState([8.25, 38.88]);
  const [speed, setSpeed] = useState(72);
  const [eta, setEta] = useState('11:30 AM');
  const [delayMins, setDelayMins] = useState(10);
  const [lastUpdated, setLastUpdated] = useState('Just now');

  // 1. Fetch user's trackable trips on mount
  useEffect(() => {
    let isMounted = true;
    async function loadTrackableTrips() {
      if (!isAuthenticated) {
        setLoading(false);
        return;
      }
      try {
        const res = await tripsApi.getActiveTrackable();
        const trips = res.data?.trips || [];
        if (isMounted) {
          setTrackableTrips(trips);
          if (!tripId && trips.length > 0) {
            setSelectedTripId(trips[0].trip_id);
          }
        }
      } catch (err) {
        console.error('Failed to load trackable trips:', err);
      } finally {
        if (isMounted && !tripId && trackableTrips.length === 0) {
          setLoading(false);
        }
      }
    }
    loadTrackableTrips();
    return () => { isMounted = false; };
  }, [isAuthenticated, tripId]);

  // Keep selectedTripId in sync with URL param
  useEffect(() => {
    if (tripId) {
      setSelectedTripId(tripId);
    }
  }, [tripId]);

  // 2. Fetch specific trip telemetry when selectedTripId changes
  useEffect(() => {
    let isMounted = true;
    async function fetchTrackingTelemetry() {
      if (!selectedTripId) {
        setLoading(false);
        return;
      }

      setLoading(true);
      setAccessError(null);

      try {
        const res = await tripsApi.getTracking(selectedTripId);
        const data = res.data?.tracking || res.tracking;
        if (isMounted && data) {
          setTracking(data);
          const lat = parseFloat(data.current_latitude) || 8.25;
          const lng = parseFloat(data.current_longitude) || 38.88;
          setBusPos([lat, lng]);
          if (data.arrival_time) {
            setEta(data.arrival_time.slice(0, 5));
          }
        }
      } catch (err) {
        if (isMounted) {
          if (err.status === 403 || err.message?.includes('Forbidden')) {
            setAccessError(
              err.message || 'Access Restricted: You can only track trips for which you have an active booking.'
            );
          } else if (err.status === 401) {
            setAccessError('Please sign in to track live bus telemetry.');
          } else {
            setAccessError('Trip telemetry could not be loaded.');
          }
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    fetchTrackingTelemetry();
    return () => { isMounted = false; };
  }, [selectedTripId]);

  // 3. Subtle GPS simulation drift
  useEffect(() => {
    const interval = setInterval(() => {
      setBusPos((prev) => {
        const nextLat = prev[0] - 0.0008;
        const nextLng = prev[1] - 0.0004;
        return [nextLat, nextLng];
      });
      setSpeed(Math.floor(68 + Math.random() * 8));
      setLastUpdated('A few seconds ago');
    }, 4000);

    return () => clearInterval(interval);
  }, []);

  const handleTripSelect = (id) => {
    setSelectedTripId(id);
    navigate(`/tracking/${id}`);
  };

  // Compute corridor stops based on destination
  const destName = tracking?.destination || 'Hawassa';
  const corridorStops = ROUTE_WAYPOINTS[destName] || ROUTE_WAYPOINTS.Hawassa;
  const polyline = corridorStops.map((s) => [s.lat, s.lng]);

  // Determine user role badge text
  let roleNotice = 'Passenger: Tracking Your Booked Trip';
  if (user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN') {
    roleNotice = 'Super Admin: All National Corridors Monitoring';
  } else if (user?.role === 'COMPANY_ADMIN') {
    roleNotice = `Company Admin: Tracking ${tracking?.company_name || 'Fleet'} Buses`;
  }

  // State: Not Authenticated
  if (!authLoading && !isAuthenticated) {
    return (
      <div className={`page ${styles.trackingPage}`}>
        <div className="container">
          <div className={styles.accessRestrictedCard}>
            <div className={styles.accessRestrictedIcon}>
              <Lock size={28} />
            </div>
            <h2>Authentication Required for Live Tracking</h2>
            <p>
              To ensure safety and privacy, live bus GPS tracking is restricted:
              <br />
              • <strong>Passengers</strong> can only track trips they have booked.
              <br />
              • <strong>Bus Companies</strong> can track their own fleet.
              <br />
              • <strong>Super Admins</strong> can monitor all national corridors.
            </p>
            <div className={styles.accessActionBtns}>
              <Link to={`/login?redirect=/tracking${tripId ? `/${tripId}` : ''}`} className="btn-primary">
                Sign In to Track
              </Link>
              <Link to="/search" className="btn-secondary">
                Search Trips
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // State: Access Restricted (403 Forbidden)
  if (accessError) {
    return (
      <div className={`page ${styles.trackingPage}`}>
        <div className="container">
          <div className={styles.topBar}>
            <Link to="/my-bookings" className={styles.backBtn}>
              <ArrowLeft size={18} />
              <span>{t('myBookings')}</span>
            </Link>
          </div>

          <div className={styles.accessRestrictedCard}>
            <div className={styles.accessRestrictedIcon}>
              <ShieldAlert size={30} />
            </div>
            <h2>Access Restricted</h2>
            <p>{accessError}</p>

            {trackableTrips.length > 0 ? (
              <div>
                <p style={{ fontWeight: 600, color: '#fff', marginBottom: '12px' }}>
                  Select one of your confirmed booked trips to track instead:
                </p>
                <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  {trackableTrips.map((t) => (
                    <button
                      key={t.trip_id}
                      onClick={() => handleTripSelect(t.trip_id)}
                      className="btn-secondary"
                      style={{ fontSize: '0.85rem' }}
                    >
                      {t.origin} → {t.destination} ({t.plate_number})
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className={styles.accessActionBtns}>
                <Link to="/my-bookings" className="btn-primary">
                  View My Bookings
                </Link>
                <Link to="/search" className="btn-secondary">
                  Book a New Trip
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // State: No trackable trips for this user
  if (!loading && !tracking && trackableTrips.length === 0) {
    return (
      <div className={`page ${styles.trackingPage}`}>
        <div className="container">
          <div className={styles.topBar}>
            <Link to="/my-bookings" className={styles.backBtn}>
              <ArrowLeft size={18} />
              <span>{t('myBookings')}</span>
            </Link>
          </div>

          <div className={styles.noTripsCard}>
            <div className={styles.noTripsIcon}>
              <Bus size={30} />
            </div>
            <h2>No Active Trips to Track</h2>
            <p>
              You do not currently have any active or upcoming booked trips to track.
              Once your ticket is confirmed, your live bus location and GPS telemetry will appear here in real-time.
            </p>
            <div className={styles.accessActionBtns}>
              <Link to="/search" className="btn-primary">
                Explore Ethiopian Routes
              </Link>
              <Link to="/my-bookings" className="btn-secondary">
                My Bookings & Tickets
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`page ${styles.trackingPage}`}>
      <div className="container">
        {/* Top Header */}
        <div className={styles.topBar}>
          <Link to="/my-bookings" className={styles.backBtn}>
            <ArrowLeft size={18} />
            <span>{t('myBookings')}</span>
          </Link>

          <div className={styles.headerInfo}>
            <div className={styles.headerTitleWrap}>
              <h1 className={styles.title}>{t('liveTracking')}</h1>
              <StatusBadge status={tracking?.trip_status || 'EN_ROUTE'} size="sm" />
            </div>
            <span className={styles.routeHeader}>
              {tracking?.origin || 'Addis Ababa'} → {tracking?.destination || 'Hawassa'} (
              {tracking?.company_name || 'Selam Bus'} • {tracking?.plate_number || 'ET-3-01234'})
            </span>

            {/* If user has multiple trackable trips, show selector */}
            {trackableTrips.length > 1 && (
              <div className={styles.tripSelectorWrap}>
                <Layers size={13} style={{ color: 'var(--teal)' }} />
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Switch Trip:</span>
                <select
                  value={selectedTripId}
                  onChange={(e) => handleTripSelect(e.target.value)}
                  className={styles.tripSelect}
                >
                  {trackableTrips.map((tr) => (
                    <option key={tr.trip_id} value={tr.trip_id}>
                      {tr.origin} → {tr.destination} ({tr.plate_number})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', background: 'rgba(255,255,255,0.05)', padding: '5px 12px', borderRadius: '12px' }}>
              <Sparkles size={12} style={{ display: 'inline', marginRight: '5px', color: '#10B981' }} />
              {roleNotice}
            </div>
            <div className={styles.liveIndicator}>
              <span className={styles.liveDot} />
              <span>GPS LIVE</span>
            </div>
          </div>
        </div>

        {/* Main Grid: Map + Side Operations Timeline */}
        <div className={styles.trackingGrid}>
          {/* Map Section */}
          <div className={`glass-card ${styles.mapCard}`}>
            <div className={styles.mapWrap}>
              <MapContainer
                center={busPos}
                zoom={8}
                scrollWheelZoom={true}
                className={styles.leafletContainer}
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />

                {/* Route Line */}
                <Polyline
                  positions={polyline}
                  color="#0D9488"
                  weight={5}
                  opacity={0.8}
                />

                {/* Bus Marker */}
                <Marker position={busPos} icon={busIcon}>
                  <Popup>
                    <div style={{ color: '#0F172A', fontWeight: 600 }}>
                      <strong>{tracking?.company_name || 'Selam Bus'} ({tracking?.plate_number || 'ET-3-01234'})</strong><br />
                      Speed: {speed} km/h<br />
                      GPS: {busPos[0].toFixed(4)}, {busPos[1].toFixed(4)}<br />
                      Next: Batu (Ziway)
                    </div>
                  </Popup>
                </Marker>

                {/* Stop Markers */}
                {corridorStops.map((stop, i) => (
                  <Marker key={i} position={[stop.lat, stop.lng]} icon={stopIcon}>
                    <Popup>
                      <div style={{ color: '#0F172A' }}>
                        <strong>{stop.name}</strong><br />
                        ETA: {stop.time}
                      </div>
                    </Popup>
                  </Marker>
                ))}
              </MapContainer>
            </div>

            {/* Quick telemetry HUD overlay */}
            <div className={styles.telemetryHud}>
              <div className={styles.hudItem}>
                <span className={styles.hudLabel}>Current Speed</span>
                <span className={styles.hudVal}>{speed} <small>km/h</small></span>
              </div>
              <div className={styles.hudDivider} />
              <div className={styles.hudItem}>
                <span className={styles.hudLabel}>Estimated Arrival</span>
                <span className={styles.hudVal}>{eta}</span>
              </div>
              <div className={styles.hudDivider} />
              <div className={styles.hudItem}>
                <span className={styles.hudLabel}>Punctuality</span>
                <span className={`${styles.hudVal} ${styles.hudDelay}`}>
                  +{delayMins} min delay
                </span>
              </div>
              <div className={styles.hudDivider} />
              <div className={styles.hudItem}>
                <span className={styles.hudLabel}>GPS Update</span>
                <span className={styles.hudVal}>{lastUpdated}</span>
              </div>
            </div>
          </div>

          {/* Side Info & Timeline */}
          <aside className={styles.sideCol}>
            {/* Driver & Bus Card */}
            <div className={`glass-card ${styles.driverCard}`}>
              <div className={styles.driverRow}>
                <div className={styles.driverAvatar}>
                  <Bus size={22} />
                </div>
                <div className={styles.driverMeta}>
                  <h4 className={styles.driverName}>
                    {tracking?.driver_name || 'Abebe Kebede'}
                  </h4>
                  <span className={styles.driverRole}>
                    {tracking?.company_name || 'Selam Bus'} • Certified Operator
                  </span>
                </div>
              </div>
              <div className={styles.busInfoRow}>
                <span>Bus Plate: <strong>{tracking?.plate_number || 'ET-3-01234'}</strong></span>
                <span>Type: <strong>{tracking?.bus_type || 'LUXURY_COACH'}</strong></span>
              </div>
              {tracking?.driver_phone && (
                <div style={{ marginTop: '10px', fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Phone size={13} style={{ color: 'var(--teal)' }} />
                  <span>Dispatcher: {tracking.driver_phone}</span>
                </div>
              )}
            </div>

            {/* Delay Notice */}
            {delayMins > 0 && (
              <div className={styles.alertCard}>
                <AlertTriangle size={18} />
                <div>
                  <strong>Traffic & Highway Advisory</strong>
                  <p>Heavy traffic around Modjo expressway toll exit. Driver is maintaining safe speed.</p>
                </div>
              </div>
            )}

            {/* Route Stops Timeline */}
            <div className={`glass-card ${styles.timelineCard}`}>
              <h3 className={styles.timelineHeading}>Route Stops & Corridor ETA</h3>
              
              <div className={styles.stopsList}>
                {corridorStops.map((stop, idx) => (
                  <div 
                    key={idx} 
                    className={`${styles.stopItem} ${stop.passed ? styles.stopPassed : ''} ${stop.currentNext ? styles.stopNext : ''}`}
                  >
                    <div className={styles.stopIndicator}>
                      {stop.passed ? (
                        <CheckCircle size={16} className={styles.checkIcon} />
                      ) : (
                        <div className={styles.stopDot} />
                      )}
                      {idx < corridorStops.length - 1 && <div className={styles.stopLine} />}
                    </div>

                    <div className={styles.stopInfo}>
                      <span className={styles.stopName}>{stop.name}</span>
                      <span className={styles.stopTime}>
                        {stop.passed ? 'Departed' : `Est. ${stop.time}`}
                      </span>
                    </div>

                    {stop.currentNext && (
                      <span className={styles.nextBadge}>NEXT STOP</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
