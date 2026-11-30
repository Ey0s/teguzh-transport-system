import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, FlatList, StyleSheet, RefreshControl,
} from 'react-native';
import { colors } from '../../theme/colors';
import { useLang } from '../../context/LanguageContext';
import { getInspectorTrips, getPassengerManifest } from '../../services/tripService';
import Header from '../../components/Header';
import Card from '../../components/Card';
import EmptyState from '../../components/EmptyState';
import LoadingScreen from '../../components/LoadingScreen';

function localDateKey() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Addis_Ababa',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  return year && month && day ? `${year}-${month}-${day}` : null;
}

function tripDate(trip) {
  return String(trip?.trip_date ?? trip?.date ?? '').slice(0, 10);
}

export default function BoardingLogScreen() {
  const { t } = useLang();
  const [manifest, setManifest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const loadManifest = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const result = await getInspectorTrips();
      const trips = Array.isArray(result)
        ? result
        : result?.data?.trips ?? result?.trips ?? [];
      const today = localDateKey();
      const trip = trips.find((item) => tripDate(item) === today)
        ?? trips.find((item) => tripDate(item) >= today)
        ?? trips[0];

      if (!trip?.id) {
        setManifest(null);
        return;
      }

      setManifest(await getPassengerManifest(trip.id));
    } catch (err) {
      setError(err.message || t('error'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => { loadManifest(); }, [loadManifest]);

  if (loading) return <LoadingScreen message={t('loading')} />;

  const passengers = manifest?.passengers ?? [];
  const boarded = passengers.filter((item) => item.ticket_status === 'USED');
  const notBoarded = passengers.filter((item) => item.ticket_status !== 'USED');

  return (
    <View style={styles.container}>
      <Header title={t('boardingLog')} subtitle="All booked passengers" />

      {error ? (
        <EmptyState icon="wifi-outline" title={t('error')} subtitle={error} action={loadManifest} actionLabel={t('retry')} />
      ) : passengers.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title={t('noManifest')}
          subtitle="Booked passengers will appear here."
          action={() => loadManifest(true)}
          actionLabel={t('refreshManifest')}
        />
      ) : (
        <FlatList
          data={passengers}
          keyExtractor={(item) => item.booking_id ?? item.ticket_id ?? String(item.seat_number)}
          renderItem={({ item }) => <PassengerRow item={item} />}
          ListHeaderComponent={(
            <View style={styles.stats}>
              <Stat label="TOTAL" value={passengers.length} color={colors.info} />
              <Stat label="BOARDED" value={boarded.length} color={colors.success} />
              <Stat label="NOT BOARDED" value={notBoarded.length} color={colors.warning} />
            </View>
          )}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); loadManifest(true); }}
              tintColor={colors.accent}
            />
          }
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

function PassengerRow({ item }) {
  const isBoarded = item.ticket_status === 'USED';
  const seats = item.seat_numbers?.length
    ? item.seat_numbers.join(', ')
    : item.seat_number ?? '—';

  return (
    <Card padding={14} style={[styles.card, isBoarded ? styles.boardedCard : styles.pendingCard]}>
      <View style={styles.row}>
        <View style={[styles.statusDot, { backgroundColor: isBoarded ? colors.success : colors.warning }]} />
        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>{item.passenger_name ?? '—'}</Text>
          <Text style={styles.details}>Seat {seats}</Text>
          {!!(item.passenger_phone ?? item.phone) && (
            <Text style={styles.details}>{item.passenger_phone ?? item.phone}</Text>
          )}
        </View>
        <View style={[styles.statusLabel, { backgroundColor: isBoarded ? 'rgba(16,185,129,0.14)' : 'rgba(245,158,11,0.14)' }]}>
          <Text style={[styles.statusText, { color: isBoarded ? colors.success : colors.warning }]}>
            {isBoarded ? 'BOARDED' : 'NOT BOARDED'}
          </Text>
        </View>
      </View>
    </Card>
  );
}

function Stat({ label, value, color }) {
  return (
    <View style={[styles.stat, { borderColor: `${color}66` }]}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgDark },
  stats: { flexDirection: 'row', gap: 8, paddingBottom: 12 },
  stat: {
    flex: 1, alignItems: 'center', backgroundColor: colors.bgCard,
    borderRadius: 12, borderWidth: 1, paddingVertical: 10,
  },
  statValue: { fontSize: 20, fontWeight: '800' },
  statLabel: { color: colors.textMuted, fontSize: 9, fontWeight: '700', marginTop: 2 },
  list: { padding: 16, paddingTop: 12, paddingBottom: 32 },
  card: { borderLeftWidth: 3 },
  boardedCard: { borderLeftColor: colors.success },
  pendingCard: { borderLeftColor: colors.warning },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  statusDot: { width: 9, height: 9, borderRadius: 5 },
  info: { flex: 1 },
  name: { color: colors.textPrimary, fontSize: 14, fontWeight: '700' },
  details: { color: colors.textMuted, fontSize: 12, marginTop: 3 },
  statusLabel: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6 },
  statusText: { fontSize: 10, fontWeight: '800' },
});
