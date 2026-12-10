import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Activity, BusFront, MapPin, Navigation, RefreshCw } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { getTrackableTrips, getTripTracking } from '../services/passenger';
import { colors } from '../theme/colors';
import { EmptyState, LoadingState, Notice, PageHeader, Panel, PassengerScreen } from '../components/PassengerUI';

export default function TrackingScreen({ navigation, route }) {
  const { user } = useAuth();
  const { t, lang } = useLang();
  const requestedTripId = route.params?.tripId;
  const [tripId, setTripId] = useState(requestedTripId || '');
  const [trips, setTrips] = useState([]);
  const [tracking, setTracking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadTracking = useCallback(async (refresh = false) => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      if (requestedTripId || tripId) {
        const id = tripId || requestedTripId;
        setTripId(id);
        const [liveData, availableTrips] = await Promise.all([
          getTripTracking(id),
          getTrackableTrips(),
        ]);
        setTracking(liveData || null);
        setTrips(availableTrips);
      } else {
        const availableTrips = await getTrackableTrips();
        setTrips(availableTrips);
        const firstTrip = availableTrips[0];
        if (firstTrip?.id) {
          setTripId(firstTrip.id);
          setTracking(await getTripTracking(firstTrip.id));
        } else {
          setTracking(null);
        }
      }
    } catch (requestError) {
      setError(requestError.message || t('couldNotLoadTracking'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [requestedTripId, t, tripId, user]);

  useFocusEffect(useCallback(() => {
    loadTracking();
    const timer = setInterval(() => loadTracking(true), 30000);
    return () => clearInterval(timer);
  }, [loadTracking]));

  const activeTrip = trips.find((trip) => trip.id === tripId);
  const origin = tracking?.origin || tracking?.route?.origin || activeTrip?.origin || t('departureCity');
  const destination = tracking?.destination || tracking?.route?.destination || activeTrip?.destination || t('destinationCity');
  const latitude = tracking?.current_latitude;
  const longitude = tracking?.current_longitude;

  return (
    <PassengerScreen>
      <PageHeader
        title={t('liveTrackingTitle')}
        subtitle={t('trackingSubtitle')}
        onBack={() => navigation.goBack()}
        right={<TouchableOpacity style={styles.refresh} onPress={() => loadTracking(true)} disabled={refreshing} accessibilityRole="button"><RefreshCw size={17} color={colors.primaryLight} /></TouchableOpacity>}
      />
      {error ? <Notice message={error} error /> : null}
      {!user ? (
        <EmptyState title={t('signInToTrack')} detail={t('trackingSignInHelp')} action={t('login')} onAction={() => navigation.navigate('Login')} />
      ) : loading ? (
        <LoadingState label={t('connectingToUpdates')} />
      ) : !tracking ? (
        <EmptyState title={t('noActiveTrip')} detail={t('noActiveTripHelp')} />
      ) : (
        <>
          <Panel style={styles.hero}>
            <View style={styles.liveLabel}><View style={styles.dot} /><Text style={styles.liveText}>{t('liveTrip')}</Text></View>
            <View style={styles.route}>
              <BusFront size={19} color={colors.primaryLight} />
              <Text style={styles.routeText}>{origin} <Text style={styles.arrow}>→</Text> {destination}</Text>
            </View>
            <Text style={styles.status}>{String(tracking.trip_status || activeTrip?.trip_status || 'EN_ROUTE').replace(/_/g, ' ')}</Text>
          </Panel>
          <Panel style={styles.metrics}>
            <Metric icon={<Navigation size={16} color={colors.accentLight} />} label={t('currentLocation')} value={latitude != null && longitude != null ? `${Number(latitude).toFixed(4)}, ${Number(longitude).toFixed(4)}` : t('locationNotReported')} />
            <Metric icon={<Activity size={16} color={colors.accentLight} />} label={t('speed')} value={tracking.current_speed != null ? `${tracking.current_speed} km/h` : t('notReported')} />
            <Metric icon={<MapPin size={16} color={colors.accentLight} />} label={t('estimatedArrival')} value={tracking.estimated_arrival ? new Date(tracking.estimated_arrival).toLocaleString(lang === 'am' ? 'am-ET' : lang === 'om' ? 'om-ET' : 'en') : t('notAvailable')} />
            <Metric icon={<BusFront size={16} color={colors.accentLight} />} label={t('bus')} value={`${tracking.company_name || activeTrip?.company_name || t('operator')} · ${tracking.plate_number || activeTrip?.plate_number || t('plateNotListed')}`} />
          </Panel>
          {trips.length > 1 ? (
            <View style={styles.otherTrips}>
              <Text style={styles.otherHeading}>{t('trackableTrips')}</Text>
              {trips.map((trip) => (
                <TouchableOpacity key={trip.id} style={[styles.trip, trip.id === tripId && styles.tripActive]} onPress={() => { setTripId(trip.id); loadSpecificTrip(trip.id); }} accessibilityRole="button">
                  <Text style={styles.tripText}>{trip.origin || 'Departure'} → {trip.destination || 'Destination'}</Text>
                  <Text style={styles.tripStatus}>{String(trip.trip_status || 'EN_ROUTE').replace(/_/g, ' ')}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </>
      )}
    </PassengerScreen>
  );

  async function loadSpecificTrip(id) {
    setTripId(id);
    setLoading(true);
    setError('');
    try {
      setTracking(await getTripTracking(id));
    } catch (requestError) {
      setError(requestError.message || t('couldNotLoadTripTracking'));
    } finally {
      setLoading(false);
    }
  }
}

function Metric({ icon, label, value }) {
  return <View style={styles.metric}><View style={styles.metricIcon}>{icon}</View><View style={styles.metricCopy}><Text style={styles.metricLabel}>{label}</Text><Text style={styles.metricValue}>{value}</Text></View></View>;
}

const styles = StyleSheet.create({
  refresh: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border },
  hero: { padding: 18, gap: 12, backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  liveLabel: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  liveText: { color: '#A8E5C5', fontSize: 9, letterSpacing: 1.2, fontWeight: '900' },
  route: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  routeText: { flex: 1, color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  arrow: { color: '#F6C36D' },
  status: { alignSelf: 'flex-start', color: colors.accentLight, fontSize: 10, fontWeight: '900', paddingVertical: 5, paddingHorizontal: 9, borderRadius: 7, backgroundColor: 'rgba(245,158,11,.12)' },
  metrics: { gap: 15 },
  metric: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  metricIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: colors.bgCardHover },
  metricCopy: { flex: 1, gap: 3 },
  metricLabel: { color: colors.textMuted, fontSize: 10 },
  metricValue: { color: colors.textPrimary, fontSize: 12, fontWeight: '700' },
  otherTrips: { gap: 9 },
  otherHeading: { color: colors.textPrimary, fontSize: 13, fontWeight: '800' },
  trip: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border },
  tripActive: { borderColor: colors.primaryLight },
  tripText: { flex: 1, color: colors.textPrimary, fontSize: 11, fontWeight: '700' },
  tripStatus: { color: colors.textMuted, fontSize: 9 },
});
