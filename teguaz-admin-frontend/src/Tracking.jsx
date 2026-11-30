import { useEffect, useState } from 'react';
import { Activity, MapPin, RefreshCw } from 'lucide-react';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

async function trackingApi() {
  const response = await fetch(`${API_URL}/trips/operations`, {
    cache: 'no-store',
    headers: { Authorization: `Bearer ${sessionStorage.getItem('teguaz_admin_token')}` },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || 'Tracking data could not be loaded.');
  return payload.data?.trips || [];
}

function coordinateText(trip) {
  if (trip.current_latitude == null || trip.current_longitude == null) return 'No GPS signal yet';
  return `${Number(trip.current_latitude).toFixed(5)}, ${Number(trip.current_longitude).toFixed(5)}`;
}

const busIcon = L.divIcon({
  className: 'tracking-bus-marker',
  html: '<span>BUS</span>',
  iconSize: [42, 30],
  iconAnchor: [21, 15],
  popupAnchor: [0, -17],
});

function FleetViewport({ trips }) {
  const map = useMap();
  useEffect(() => {
    const points = trips
      .filter((trip) => trip.current_latitude != null && trip.current_longitude != null)
      .map((trip) => [Number(trip.current_latitude), Number(trip.current_longitude)]);
    if (points.length === 1) map.setView(points[0], 13, { animate: true });
    if (points.length > 1) map.fitBounds(points, { padding: [36, 36], maxZoom: 14, animate: true });
  }, [map, trips]);
  return null;
}

export function Tracking() {
  const [trips, setTrips] = useState([]);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [error, setError] = useState('');
  const load = async () => {
    try { setTrips(await trackingApi()); setUpdatedAt(new Date()); setError(''); } catch (loadError) { setError(loadError.message); }
  };
  useEffect(() => { load(); const timer = window.setInterval(load, 15000); return () => window.clearInterval(timer); }, []);
  const active = trips.filter((trip) => ['EN_ROUTE', 'DELAYED', 'SCHEDULED'].includes(trip.trip_status));
  const located = active.filter((trip) => trip.current_latitude != null && trip.current_longitude != null);
  return <section className="tracking-panel admin-panel">
    <div className="tracking-heading"><div><p className="eyebrow">Operations tracking</p><h2>Fleet location board</h2><p>Polling the protected backend telemetry feed every 15 seconds.</p></div><button className="refresh" onClick={load}><RefreshCw size={15} /> Refresh</button></div>
    {error && <div className="tracking-error">{error}</div>}
    {!error && !active.length && <div className="tracking-empty"><Activity size={22} /><strong>No active trips</strong><span>Dispatched buses will appear here with their status and latest coordinates.</span></div>}
    {!error && active.length > 0 && <div className="tracking-map-wrap"><MapContainer className="tracking-map" center={[9.03, 38.74]} zoom={6} scrollWheelZoom><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" /><FleetViewport trips={located} />{located.map((trip) => <Marker key={trip.id} position={[Number(trip.current_latitude), Number(trip.current_longitude)]} icon={busIcon}><Popup><strong>{trip.plate_number}</strong><br />{trip.origin} to {trip.destination}<br />{trip.company_name}<br />Status: {trip.trip_status}</Popup></Marker>)}</MapContainer><div className="tracking-map-caption"><MapPin size={14} /> {located.length ? `${located.length} bus${located.length > 1 ? 'es' : ''} on map` : 'No GPS coordinates received yet'}</div></div>}
    <div className="tracking-list">{active.map((trip) => <article className="tracking-row" key={trip.id}><div className={`tracking-status ${String(trip.trip_status).toLowerCase()}`}><Activity size={17} /></div><div className="tracking-route"><strong>{trip.origin} <span>to</span> {trip.destination}</strong><small>{trip.company_name} · {trip.plate_number} · Driver {trip.driver_name}</small></div><div className="tracking-location"><MapPin size={15} /><span>{coordinateText(trip)}</span></div><span className="status active">{trip.trip_status}</span></article>)}</div>
    <small className="tracking-updated">{updatedAt ? `Last updated ${updatedAt.toLocaleTimeString()}` : 'Loading telemetry...'}</small>
  </section>;
}
