import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, ScrollView, RefreshControl,
  StyleSheet, Alert, TouchableOpacity,
} from 'react-native';
import * as Location from 'expo-location';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';
import { useLang } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { getDriverTrips, updateTripMetrics } from '../../services/tripService';
import Header      from '../../components/Header';
import Card        from '../../components/Card';
import StatusBadge from '../../components/StatusBadge';
import InfoRow     from '../../components/InfoRow';
import Button      from '../../components/Button';
import EmptyState  from '../../components/EmptyState';
import LoadingScreen from '../../components/LoadingScreen';

function getLocalDateKey(dateValue = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Addis_Ababa',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(dateValue);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  return year && month && day ? `${year}-${month}-${day}` : null;
}

function normalizeDateKey(dateValue) {
  if (!dateValue) return null;

  if (typeof dateValue === 'string') {
    const trimmed = dateValue.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    if (/^\d{4}-\d{2}-\d{2}[T\s].+$/.test(trimmed)) {
      const parsed = new Date(trimmed);
      if (!Number.isNaN(parsed.getTime())) return getLocalDateKey(parsed);
    }
    if (trimmed.includes('T') || trimmed.includes(' ')) {
      const parsed = new Date(trimmed);
      if (!Number.isNaN(parsed.getTime())) return getLocalDateKey(parsed);
    }
  }

  if (dateValue instanceof Date && !Number.isNaN(dateValue.getTime())) {
    return getLocalDateKey(dateValue);
  }

  const parsed = new Date(dateValue);
  if (!Number.isNaN(parsed.getTime())) return getLocalDateKey(parsed);
  return null;
}

function unwrapTripList(result) {
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.data)) return result.data;
  if (Array.isArray(result?.data?.trips)) return result.data.trips;
  if (Array.isArray(result?.trips)) return result.trips;
  if (Array.isArray(result?.data?.data)) return result.data.data;
  return [];
}

function pickRelevantTrip(list, todayKey) {
  if (!Array.isArray(list) || !list.length) return null;

  const normalized = list
    .map((trip) => ({ trip, key: normalizeDateKey(trip?.trip_date ?? trip?.date ?? trip?.tripDate) }))
    .filter((entry) => entry.key);

  const exactToday = normalized
    .filter((entry) => entry.key === todayKey)
    .sort((left, right) => {
      const leftActive = ['SCHEDULED', 'EN_ROUTE', 'DELAYED'].includes(left.trip?.trip_status?.toUpperCase());
      const rightActive = ['SCHEDULED', 'EN_ROUTE', 'DELAYED'].includes(right.trip?.trip_status?.toUpperCase());
      if (leftActive !== rightActive) return leftActive ? -1 : 1;
      return String(left.trip?.departure_time || '').localeCompare(String(right.trip?.departure_time || ''));
    })[0]?.trip ?? null;
  if (exactToday) return exactToday;

  const upcoming = normalized.find((entry) => entry.key >= todayKey)?.trip ?? null;
  if (upcoming) return upcoming;

  return normalized[0]?.trip ?? null;
}

function formatTime(timeStr) {
  if (!timeStr) return '—';
  // time strings come as "HH:MM:SS" or ISO datetime
  const t = timeStr.length <= 8 ? timeStr : new Date(timeStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return t;
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-ET', { weekday: 'short', month: 'short', day: 'numeric' });
}

export default function DriverHomeScreen() {
  const { t } = useLang();
  const { user } = useAuth();

  const [trips, setTrips]         = useState([]);
  const [loading, setLoading]     = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError]         = useState(null);
  const [locationError, setLocationError] = useState(null);
  const [locationSharing, setLocationSharing] = useState(false);
  const locationSubscriptionRef = useRef(null);

  const loadTrips = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const result = await getDriverTrips();
      const list = unwrapTripList(result);
      const today = getLocalDateKey();
      const filtered = list.filter((tr) => {
        const tripDateKey = normalizeDateKey(tr?.trip_date ?? tr?.date ?? tr?.tripDate);
        const status = tr?.trip_status?.toUpperCase();
        return tripDateKey && tripDateKey >= today && !['COMPLETED', 'CANCELLED'].includes(status);
      });
      filtered.sort((a, b) => {
        const left = normalizeDateKey(a?.trip_date ?? a?.date ?? a?.tripDate) || '';
        const right = normalizeDateKey(b?.trip_date ?? b?.date ?? b?.tripDate) || '';
        return left > right ? 1 : -1;
      });
      setTrips(filtered);
    } catch (err) {
      setError(err.message || t('error'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => { loadTrips(); }, [loadTrips]);

  useEffect(() => {
    let cancelled = false;
    const activeTrip = trips.find((trip) => trip.trip_status?.toUpperCase() === 'EN_ROUTE');

    const stopSharing = async () => {
      if (locationSubscriptionRef.current) {
        locationSubscriptionRef.current.remove();
        locationSubscriptionRef.current = null;
      }
      if (!cancelled) setLocationSharing(false);
    };

    const startSharing = async () => {
      if (!activeTrip?.id) {
        await stopSharing();
        return;
      }

      if (locationSubscriptionRef.current) {
        locationSubscriptionRef.current.remove();
        locationSubscriptionRef.current = null;
      }

      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        if (!cancelled) {
          setLocationError('Location permission is required while an active trip is running.');
          setLocationSharing(false);
        }
        return;
      }

      try {
        const currentPosition = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        await updateTripMetrics(activeTrip.id, {
          current_latitude: currentPosition.coords.latitude,
          current_longitude: currentPosition.coords.longitude,
          ...(Number.isFinite(currentPosition.coords.speed) && currentPosition.coords.speed >= 0
            ? { current_speed: currentPosition.coords.speed * 3.6 }
            : {}),
        });
      } catch (locationUpdateError) {
        if (!cancelled) setLocationError(locationUpdateError.message || 'Could not send the current location.');
      }

      const subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 10000,
          distanceInterval: 25,
        },
        async ({ coords }) => {
          if (cancelled) return;
          try {
            await updateTripMetrics(activeTrip.id, {
              current_latitude: coords.latitude,
              current_longitude: coords.longitude,
              ...(Number.isFinite(coords.speed) && coords.speed >= 0
                ? { current_speed: coords.speed * 3.6 }
                : {}),
            });
            setLocationError(null);
            setLocationSharing(true);
          } catch (locationUpdateError) {
            if (!cancelled) setLocationError(locationUpdateError.message || 'Location update failed.');
          }
        },
      );

      if (cancelled) {
        subscription.remove();
        return;
      }
      locationSubscriptionRef.current = subscription;
      setLocationSharing(true);
    };

    startSharing().catch((locationStartError) => {
      if (!cancelled) {
        setLocationSharing(false);
        setLocationError(locationStartError.message || 'Could not start location sharing.');
      }
    });

    return () => {
      cancelled = true;
      if (locationSubscriptionRef.current) {
        locationSubscriptionRef.current.remove();
        locationSubscriptionRef.current = null;
      }
    };
  }, [trips]);

  const handleStatusChange = useCallback((trip, newStatus) => {
    Alert.alert(
      t('confirmAction'),
      `${t('updateStatus')}: ${newStatus}. ${t('actionCannotUndo')}`,
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('confirmAction'),
          style: newStatus === 'CANCELLED' ? 'destructive' : 'default',
          onPress: async () => {
            setActionLoading(true);
            try {
              await updateTripMetrics(trip.id, { trip_status: newStatus });
              await loadTrips(true);
            } catch (err) {
              Alert.alert(t('error'), err.message);
            } finally {
              setActionLoading(false);
            }
          },
        },
      ],
    );
  }, [t, loadTrips]);

  if (loading) return <LoadingScreen message={t('loading')} />;

  const today = getLocalDateKey();
  const todayTrip = pickRelevantTrip(trips, today) ?? pickRelevantTrip(trips, getLocalDateKey(new Date()));
  const upcoming = trips.filter((tr) => (normalizeDateKey(tr?.trip_date ?? tr?.date ?? tr?.tripDate) || '') !== (todayTrip ? normalizeDateKey(todayTrip?.trip_date ?? todayTrip?.date ?? todayTrip?.tripDate) : ''));

  return (
    <View style={styles.container}>
      <Header
        title={t('todayTrip')}
        subtitle={`${user?.full_name ?? ''} · ${formatDate(new Date().toISOString())}`}
        showLangToggle
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); loadTrips(true); }}
            tintColor={colors.primary}
          />
        }
      >
        {error ? (
          <EmptyState
            icon="wifi-outline"
            title={t('error')}
            subtitle={error}
            action={() => loadTrips()}
            actionLabel={t('retry')}
          />
        ) : !todayTrip ? (
          <EmptyState
            icon="bus-outline"
            title={t('noTripAssigned')}
            subtitle={t('noTripSubtitle')}
            action={() => loadTrips(true)}
            actionLabel={t('retry')}
          />
        ) : (
          <>
            {locationError && todayTrip.trip_status?.toUpperCase() === 'EN_ROUTE' && (
              <Text style={styles.locationError}>{locationError}</Text>
            )}
            {locationSharing && todayTrip.trip_status?.toUpperCase() === 'EN_ROUTE' && (
              <Text style={styles.locationStatus}>
                <Ionicons name="location" size={14} color={colors.success} /> Live location sharing is on
              </Text>
            )}
            {/* Today's trip hero */}
            <TripCard
              trip={todayTrip}
              isToday
              t={t}
              onStatusChange={handleStatusChange}
              actionLoading={actionLoading}
            />

            {/* Upcoming */}
            {upcoming.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Upcoming</Text>
                {upcoming.map((tr) => (
                  <TripCard key={tr.id} trip={tr} t={t} onStatusChange={handleStatusChange} actionLoading={actionLoading} />
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function TripCard({ trip, isToday = false, t, onStatusChange, actionLoading }) {
  const status = trip.trip_status?.toUpperCase();

  return (
    <Card style={styles.tripCard}>
      {/* Header row */}
      <View style={styles.tripHeader}>
        <View style={styles.routeWrap}>
          <Text style={styles.routeText}>{trip.origin}</Text>
          <Ionicons name="arrow-forward" size={14} color={colors.textMuted} style={styles.arrow} />
          <Text style={styles.routeText}>{trip.destination}</Text>
        </View>
        <StatusBadge status={status} />
      </View>

      {/* Date accent */}
      {isToday && (
        <LinearGradient
          colors={['rgba(13,148,136,0.12)', 'transparent']}
          style={styles.todayBanner}
        >
          <Ionicons name="today-outline" size={13} color={colors.primary} />
          <Text style={styles.todayLabel}>{t('today')}</Text>
        </LinearGradient>
      )}

      {/* Details */}
      <View style={styles.infoBlock}>
        <InfoRow label={t('departure')} value={formatTime(trip.departure_time)} />
        <InfoRow label={t('arrival')}   value={formatTime(trip.arrival_time)} />
        <InfoRow label={t('busPlate')}  value={trip.plate_number ?? trip.bus_plate} />
        <InfoRow label={t('busType')}   value={trip.bus_type} />
        <InfoRow label={t('capacity')}  value={trip.capacity?.toString()} last />
      </View>

      {/* Action buttons — only for today's SCHEDULED or EN_ROUTE trip */}
      {isToday && (
        <View style={styles.actions}>
          {status === 'SCHEDULED' && (
            <Button
              label={t('startTrip')}
              onPress={() => onStatusChange(trip, 'EN_ROUTE')}
              loading={actionLoading}
              size="sm"
              style={styles.actionBtn}
              icon={<Ionicons name="play-circle-outline" size={16} color="#fff" />}
            />
          )}
          {status === 'EN_ROUTE' && (
            <>
              <Button
                label={t('completeTrip')}
                onPress={() => onStatusChange(trip, 'COMPLETED')}
                loading={actionLoading}
                size="sm"
                style={styles.actionBtn}
                icon={<Ionicons name="checkmark-circle-outline" size={16} color="#fff" />}
              />
              <Button
                label={t('cancelTrip')}
                onPress={() => onStatusChange(trip, 'CANCELLED')}
                loading={actionLoading}
                variant="danger"
                size="sm"
                style={styles.actionBtn}
                icon={<Ionicons name="close-circle-outline" size={16} color="#fff" />}
              />
            </>
          )}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgDark },
  scroll:    { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 32, gap: 16 },

  tripCard: { gap: 0, overflow: 'hidden' },
  tripHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    padding: 16,
    paddingBottom: 0,
  },
  locationStatus: {
    color: colors.success,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 10,
    textAlign: 'center',
  },
  locationError: {
    color: colors.danger,
    fontSize: 13,
    marginBottom: 10,
    textAlign: 'center',
  },
  routeWrap: { flexDirection: 'row', alignItems: 'center', flex: 1, flexWrap: 'wrap' },
  routeText: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  arrow:     { marginHorizontal: 6 },

  todayBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  todayLabel: { fontSize: 11, color: colors.primary, fontWeight: '700', letterSpacing: 0.8 },

  infoBlock: { paddingHorizontal: 16 },

  actions: {
    flexDirection: 'row',
    gap: 10,
    padding: 16,
    paddingTop: 14,
    flexWrap: 'wrap',
  },
  actionBtn: { flex: 1, minWidth: 120 },

  section: { gap: 12 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
});
