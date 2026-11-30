import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, ScrollView, TextInput,
  StyleSheet, Alert, TouchableOpacity,
} from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '../../theme/colors';
import { useLang } from '../../context/LanguageContext';
import { getDriverTrips, getTripTracking, updateTripMetrics } from '../../services/tripService';
import { TELEMETRY_POLL_MS } from '../../constants/Config';
import Header      from '../../components/Header';
import Card        from '../../components/Card';
import StatusBadge from '../../components/StatusBadge';
import Button      from '../../components/Button';
import InfoRow     from '../../components/InfoRow';
import LoadingScreen from '../../components/LoadingScreen';
import EmptyState  from '../../components/EmptyState';

const STATUS_OPTS = ['SCHEDULED', 'EN_ROUTE', 'DELAYED', 'COMPLETED', 'CANCELLED'];

export default function TelemetryScreen() {
  const { t } = useLang();
  const pollRef = useRef(null);

  const [tripId, setTripId]         = useState(null);
  const [tracking, setTracking]     = useState(null);
  const [loading, setLoading]       = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError]           = useState(null);

  // Form state
  const [speed, setSpeed]   = useState('');
  const [lat, setLat]       = useState('');
  const [lon, setLon]       = useState('');
  const [newStatus, setNewStatus] = useState('');

  const getLocalDateKey = useCallback(() => {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Addis_Ababa',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = formatter.formatToParts(new Date());
    const year = parts.find((part) => part.type === 'year')?.value;
    const month = parts.find((part) => part.type === 'month')?.value;
    const day = parts.find((part) => part.type === 'day')?.value;
    return year && month && day ? `${year}-${month}-${day}` : null;
  }, []);

  const normalizeDateKey = useCallback((value) => {
    if (!value) return null;

    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
      if (trimmed.includes('T') || trimmed.includes(' ')) {
        const parsed = new Date(trimmed);
        if (!Number.isNaN(parsed.getTime())) {
          const formatter = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Africa/Addis_Ababa',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          });
          const parts = formatter.formatToParts(parsed);
          const year = parts.find((part) => part.type === 'year')?.value;
          const month = parts.find((part) => part.type === 'month')?.value;
          const day = parts.find((part) => part.type === 'day')?.value;
          return year && month && day ? `${year}-${month}-${day}` : null;
        }
      }
    }

    return null;
  }, []);

  // ── Load today's trip then poll tracking ────────────────────────────────
  const loadTodayTrip = useCallback(async () => {
    const result = await getDriverTrips();
    const list = Array.isArray(result)
      ? result
      : Array.isArray(result?.data)
        ? result.data
        : result?.data?.trips ?? result?.trips ?? [];
    const today = getLocalDateKey();
    const active = list.find((tr) => normalizeDateKey(tr?.trip_date ?? tr?.date ?? tr?.tripDate) === today && tr.trip_status === 'EN_ROUTE');
    if (active) return active.id ?? null;
    const fallback = list.find((tr) => normalizeDateKey(tr?.trip_date ?? tr?.date ?? tr?.tripDate) === today) ?? list.find((tr) => (normalizeDateKey(tr?.trip_date ?? tr?.date ?? tr?.tripDate) ?? '') >= (today ?? ''));
    return fallback?.id ?? list[0]?.id ?? null;
  }, [getLocalDateKey, normalizeDateKey]);

  const fetchTracking = useCallback(async (id) => {
    const data = await getTripTracking(id);
    setTracking(data);
  }, []);

  const latitude = Number(tracking?.current_latitude);
  const longitude = Number(tracking?.current_longitude);
  const hasCoordinates = Number.isFinite(latitude)
    && Number.isFinite(longitude)
    && latitude >= -90
    && latitude <= 90
    && longitude >= -180
    && longitude <= 180;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const id = await loadTodayTrip();
        if (cancelled) return;
        if (!id) { setLoading(false); return; }
        setTripId(id);
        await fetchTracking(id);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [loadTodayTrip, fetchTracking]);

  // Poll when EN_ROUTE
  useEffect(() => {
    if (!tripId || tracking?.trip_status !== 'EN_ROUTE') return;
    pollRef.current = setInterval(() => {
      fetchTracking(tripId).catch(() => {});
    }, TELEMETRY_POLL_MS);
    return () => clearInterval(pollRef.current);
  }, [tripId, tracking?.trip_status, fetchTracking]);

  const handlePush = useCallback(async () => {
    if (!tripId) return;
    const payload = {};
    if (speed.trim())   payload.current_speed     = Number(speed);
    if (lat.trim())     payload.current_latitude  = Number(lat);
    if (lon.trim())     payload.current_longitude = Number(lon);
    if (newStatus)      payload.trip_status       = newStatus;

    if (!Object.keys(payload).length) {
      Alert.alert(t('error'), 'Enter at least one value to push.');
      return;
    }

    setSubmitting(true);
    try {
      await updateTripMetrics(tripId, payload);
      await fetchTracking(tripId);
      Alert.alert('✓', t('updateSuccess'));
      setSpeed(''); setLat(''); setLon(''); setNewStatus('');
    } catch (err) {
      Alert.alert(t('error'), err.message);
    } finally {
      setSubmitting(false);
    }
  }, [tripId, speed, lat, lon, newStatus, t, fetchTracking]);

  if (loading) return <LoadingScreen message={t('loading')} />;

  if (!tripId || !tracking) {
    return (
      <View style={styles.container}>
        <Header title={t('liveTelemetry')} />
        <EmptyState icon="speedometer-outline" title={t('noTripAssigned')} subtitle={t('noTripSubtitle')} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Header title={t('liveTelemetry')} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

        {/* Live readout */}
        <LinearGradient colors={['rgba(13,148,136,0.14)', 'transparent']} style={styles.liveCard}>
          <View style={styles.liveHeader}>
            <View style={styles.liveDot} />
            <Text style={styles.liveLabel}>LIVE</Text>
            <StatusBadge status={tracking.trip_status} />
          </View>
          <View style={styles.liveGrid}>
            <LiveTile icon="speedometer-outline" label={t('speed')} value={`${tracking.current_speed ?? '—'} ${t('kmh')}`} />
            <LiveTile icon="location-outline"    label={t('latitude')}  value={tracking.current_latitude  ?? '—'} />
            <LiveTile icon="navigate-outline"    label={t('longitude')} value={tracking.current_longitude ?? '—'} />
          </View>
        </LinearGradient>

        {/* Trip summary */}
        <Card style={styles.section}>
          <InfoRow label={t('origin')}          value={tracking.origin} />
          <InfoRow label={t('destination')}     value={tracking.destination} />
          <InfoRow label={t('actualDeparture')} value={tracking.actual_departure ? new Date(tracking.actual_departure).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'} />
          <InfoRow label={t('actualArrival')}   value={tracking.actual_arrival   ? new Date(tracking.actual_arrival).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'} last />
        </Card>

        <Card style={styles.mapCard} padding={0}>
          {hasCoordinates ? (
            <MapView
              style={styles.map}
              initialRegion={{
                latitude,
                longitude,
                latitudeDelta: 0.04,
                longitudeDelta: 0.04,
              }}
              region={{
                latitude,
                longitude,
                latitudeDelta: 0.04,
                longitudeDelta: 0.04,
              }}
              showsUserLocation
              showsCompass
            >
              <Marker
                coordinate={{ latitude, longitude }}
                title={`${tracking.origin ?? ''} to ${tracking.destination ?? ''}`}
                description={tracking.trip_status}
              />
            </MapView>
          ) : (
            <View style={styles.noMapLocation}>
              <Ionicons name="location-outline" size={24} color={colors.textMuted} />
              <Text style={styles.noMapLocationText}>Waiting for the first GPS location...</Text>
            </View>
          )}
        </Card>

        {/* Push update form */}
        <Card>
          <Text style={styles.formTitle}>{t('pushUpdate')}</Text>

          <TelField
            label={`${t('speed')} (${t('kmh')})`}
            icon="speedometer-outline"
            value={speed}
            onChangeText={setSpeed}
            placeholder={t('speedPlaceholder')}
            keyboardType="numeric"
          />
          <TelField
            label={t('latitude')}
            icon="location-outline"
            value={lat}
            onChangeText={setLat}
            placeholder={t('latPlaceholder')}
            keyboardType="decimal-pad"
          />
          <TelField
            label={t('longitude')}
            icon="navigate-outline"
            value={lon}
            onChangeText={setLon}
            placeholder={t('lonPlaceholder')}
            keyboardType="decimal-pad"
          />

          {/* Status picker */}
          <Text style={styles.pickLabel}>{t('currentStatus')}</Text>
          <View style={styles.statusPicker}>
            {STATUS_OPTS.map((s) => (
              <TouchableOpacity
                key={s}
                style={[styles.statusChip, newStatus === s && styles.statusChipActive]}
                onPress={() => setNewStatus((prev) => prev === s ? '' : s)}
              >
                <Text style={[styles.statusChipLabel, newStatus === s && styles.statusChipLabelActive]}>
                  {s.replace('_', ' ')}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Button
            label={submitting ? t('updating') : t('pushUpdate')}
            onPress={handlePush}
            loading={submitting}
            style={styles.pushBtn}
            icon={<Ionicons name="cloud-upload-outline" size={16} color="#fff" />}
          />
        </Card>
      </ScrollView>
    </View>
  );
}

function LiveTile({ icon, label, value }) {
  return (
    <View style={styles.tile}>
      <Ionicons name={icon} size={20} color={colors.primary} />
      <Text style={styles.tileValue}>{String(value)}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

function TelField({ label, icon, value, onChangeText, placeholder, keyboardType }) {
  return (
    <View style={styles.telField}>
      <Text style={styles.telLabel}>{label}</Text>
      <View style={styles.telInputWrap}>
        <Ionicons name={icon} size={16} color={colors.textMuted} style={{ marginRight: 8 }} />
        <TextInput
          style={styles.telInput}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          keyboardType={keyboardType}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgDark },
  scroll:    { flex: 1 },
  scrollContent: { padding: 16, gap: 16, paddingBottom: 40 },

  liveCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.primaryGlow,
    padding: 16,
  },
  liveHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  liveDot: {
    width: 8, height: 8, borderRadius: 4,
    backgroundColor: colors.success,
  },
  liveLabel: {
    fontSize: 11, fontWeight: '800', color: colors.success,
    letterSpacing: 1.5, flex: 1,
  },
  liveGrid: { flexDirection: 'row', gap: 10 },
  tile: {
    flex: 1,
    backgroundColor: colors.bgCard,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    gap: 4,
  },
  tileValue: { fontSize: 15, fontWeight: '700', color: colors.textPrimary, textAlign: 'center' },
  tileLabel: { fontSize: 11, color: colors.textMuted, textAlign: 'center' },

  section: {},
  formTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginBottom: 14 },

  telField:    { marginBottom: 12 },
  telLabel:    { fontSize: 12, fontWeight: '600', color: colors.textSecondary, marginBottom: 6 },
  telInputWrap:{
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgInput,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
  },
  mapCard: {
    overflow: 'hidden',
    marginBottom: 14,
  },
  map: {
    height: 240,
    width: '100%',
  },
  noMapLocation: {
    height: 160,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  noMapLocationText: {
    color: colors.textMuted,
    fontSize: 13,
  },
  telInput: { flex: 1, color: colors.textPrimary, fontSize: 14, paddingVertical: 11 },

  pickLabel: { fontSize: 12, fontWeight: '600', color: colors.textSecondary, marginBottom: 8 },
  statusPicker: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  statusChip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: colors.bgCardHover,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statusChipActive: { backgroundColor: 'rgba(13,148,136,0.18)', borderColor: colors.primary },
  statusChipLabel: { fontSize: 12, color: colors.textMuted, fontWeight: '600' },
  statusChipLabelActive: { color: colors.primary },

  pushBtn: { marginTop: 4 },
});
