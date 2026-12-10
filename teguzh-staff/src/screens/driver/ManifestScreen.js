import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, FlatList, RefreshControl,
  StyleSheet, TextInput, TouchableOpacity,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';
import { useLang } from '../../context/LanguageContext';
import { getInspectorTrips, getPassengerManifest } from '../../services/tripService';
import Header      from '../../components/Header';
import Card        from '../../components/Card';
import StatusBadge from '../../components/StatusBadge';
import EmptyState  from '../../components/EmptyState';
import LoadingScreen from '../../components/LoadingScreen';

export default function ManifestScreen() {
  const { t } = useLang();

  const [tripId, setTripId]         = useState(null);
  const [manifest, setManifest]     = useState(null);
  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError]           = useState(null);
  const [query, setQuery]           = useState('');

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

  const loadTodayTrip = useCallback(async () => {
    try {
      const result = await getInspectorTrips();
      const list = Array.isArray(result)
        ? result
        : Array.isArray(result?.data)
          ? result.data
          : result?.data?.trips ?? result?.trips ?? [];
      const today = getLocalDateKey();
      const exact = list.find((tr) => normalizeDateKey(tr?.trip_date ?? tr?.date ?? tr?.tripDate) === today);
      if (exact) return exact.id ?? null;
      const fallback = list.find((tr) => (normalizeDateKey(tr?.trip_date ?? tr?.date ?? tr?.tripDate) ?? '') >= (today ?? ''));
      return fallback?.id ?? list[0]?.id ?? null;
    } catch {
      return null;
    }
  }, [getLocalDateKey, normalizeDateKey]);

  const loadManifest = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const id = tripId ?? await loadTodayTrip();
      if (!id) { setManifest(null); return; }
      setTripId(id);
      const data = await getPassengerManifest(id);
      setManifest(data);
    } catch (err) {
      setError(err.message || t('error'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [tripId, loadTodayTrip, t]);

  useEffect(() => { loadManifest(); }, []);

  const passengers = manifest?.passengers ?? [];
  const filtered   = query.trim()
    ? passengers.filter((p) =>
        p.passenger_name?.toLowerCase().includes(query.toLowerCase()) ||
        (p.seat_numbers ?? [p.seat_number]).some((seat) => String(seat).includes(query)) ||
        (p.passenger_phone ?? p.phone)?.includes(query),
      )
    : passengers;

  if (loading) return <LoadingScreen message={t('loading')} />;

  const boarded = passengers.filter((p) => p.ticket_status === 'USED').length;

  return (
    <View style={styles.container}>
      <Header title={t('passengerManifest')} subtitle="Passengers on your assigned trip only" />

      {/* Stats strip */}
      {manifest && (
        <View style={styles.stats}>
          <StatPill label={t('totalPassengers')} value={passengers.length} color={colors.info} />
          <StatPill label={t('boarded')}         value={boarded}           color={colors.success} />
          <StatPill label={t('notYetBoarded')}   value={passengers.length - boarded} color={colors.accent} />
        </View>
      )}

      {/* Search */}
      <View style={styles.searchWrap}>
        <Ionicons name="search-outline" size={17} color={colors.textMuted} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search name, seat, phone…"
          placeholderTextColor={colors.textMuted}
          value={query}
          onChangeText={setQuery}
        />
        {!!query && (
          <TouchableOpacity onPress={() => setQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close-circle" size={17} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {error ? (
        <EmptyState icon="wifi-outline" title={t('error')} subtitle={error} action={loadManifest} actionLabel={t('retry')} />
      ) : !manifest || passengers.length === 0 ? (
        <EmptyState icon="people-outline" title={t('noManifest')} action={() => loadManifest(true)} actionLabel={t('refreshManifest')} />
      ) : filtered.length === 0 ? (
        <EmptyState icon="search-outline" title="No results" subtitle={`No passengers match "${query}"`} action={() => setQuery('')} actionLabel="Clear" />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.booking_id ?? item.ticket_id ?? String(item.seat_number)}
          renderItem={({ item }) => <PassengerRow item={item} t={t} />}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); loadManifest(true); }}
              tintColor={colors.primary}
            />
          }
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

function PassengerRow({ item, t }) {
  const status = item.ticket_status ?? 'PENDING';
  const seats = item.seat_numbers?.length
    ? item.seat_numbers.join(', ')
    : item.seat_number ?? '—';
  return (
    <Card style={styles.row} padding={14}>
      <View style={styles.rowLeft}>
        <View style={styles.seatBadge}>
          <Text style={styles.seatNum}>{seats}</Text>
        </View>
        <View style={styles.passengerInfo}>
          <Text style={styles.passengerName} numberOfLines={1}>{item.passenger_name ?? '—'}</Text>
          {!!(item.passenger_phone ?? item.phone) && (
            <Text style={styles.passengerPhone}>{item.passenger_phone ?? item.phone}</Text>
          )}
          {!!item.boarding_city && (
            <Text style={styles.passengerPhone}>Boards at {item.boarding_city}</Text>
          )}
        </View>
      </View>
      <StatusBadge status={status} />
    </Card>
  );
}

function StatPill({ label, value, color }) {
  return (
    <View style={[styles.pill, { borderColor: color + '40' }]}>
      <Text style={[styles.pillValue, { color }]}>{value}</Text>
      <Text style={styles.pillLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgDark },

  stats: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
  },
  pill: {
    flex: 1,
    backgroundColor: colors.bgCard,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  pillValue: { fontSize: 22, fontWeight: '800' },
  pillLabel: { fontSize: 11, color: colors.textMuted, marginTop: 2, fontWeight: '600' },

  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 10,
    backgroundColor: colors.bgInput,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  searchIcon:  { marginRight: 8 },
  searchInput: { flex: 1, color: colors.textPrimary, fontSize: 14, paddingVertical: 10 },

  list:      { padding: 16, paddingTop: 4, paddingBottom: 32 },
  separator: { height: 8 },

  row:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowLeft:  { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 12 },
  seatBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(13,148,136,0.14)',
    borderWidth: 1,
    borderColor: colors.primaryGlow,
    justifyContent: 'center',
    alignItems: 'center',
  },
  seatNum:       { fontSize: 14, fontWeight: '800', color: colors.primary },
  passengerInfo: { flex: 1 },
  passengerName: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  passengerPhone:{ fontSize: 12, color: colors.textMuted, marginTop: 2 },
});
