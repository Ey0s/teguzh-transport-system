import React, { useCallback, useState } from 'react';
import { RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ArrowRight, BusFront, CalendarDays, TicketCheck } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { getMyBookings } from '../services/passenger';
import { colors } from '../theme/colors';
import { EmptyState, LoadingState, Notice, PageHeader, Panel, PassengerScreen, PrimaryButton } from '../components/PassengerUI';

function getRoute(booking, t) {
  const trip = booking.trip || {};
  return {
    origin: booking.origin || trip.origin || trip.schedule?.route?.origin || t('departureCity'),
    destination: booking.destination || trip.destination || trip.schedule?.route?.destination || t('destinationCity'),
  };
}

export default function BookingsScreen({ navigation }) {
  const { user } = useAuth();
  const { t } = useLang();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadBookings = useCallback(async (refresh = false) => {
    if (!user) {
      setLoading(false);
      setBookings([]);
      return;
    }
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      setBookings(await getMyBookings());
    } catch (requestError) {
      setError(requestError.message || t('couldNotLoadBookings'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t, user]);

  useFocusEffect(useCallback(() => {
    loadBookings();
  }, [loadBookings]));

  return (
    <PassengerScreen>
      <PageHeader title={t('myTrips')} subtitle={t('myTripsSubtitle')} />
      {error ? <Notice message={error} error /> : null}
      {!user ? (
        <EmptyState
          title={t('signInToTrips')}
          detail={t('tripsSignInHelp')}
          action={t('login')}
          onAction={() => navigation.getParent()?.navigate('Login')}
        />
      ) : loading ? (
        <LoadingState label={t('loadingBookings')} />
      ) : bookings.length === 0 ? (
        <EmptyState title={t('noTripsBooked')} detail={t('bookFirstSeat')} action={t('exploreTrips')} onAction={() => navigation.navigate('Home')} />
      ) : (
        <View style={styles.list}>
          <Text style={styles.listLabel}>{bookings.length} {bookings.length === 1 ? t('reservation') : t('reservations')}</Text>
          {bookings.map((booking) => {
            const route = getRoute(booking, t);
            const status = String(booking.booking_status || booking.status || 'PENDING').toUpperCase();
            return (
              <TouchableOpacity
                key={booking.id}
                style={styles.card}
                onPress={() => navigation.getParent()?.navigate('BookingDetails', { bookingId: booking.id })}
                accessibilityRole="button"
              >
                <View style={styles.cardTop}>
                  <View style={styles.icon}><BusFront size={17} color={colors.primaryLight} /></View>
                  <View style={styles.routeCopy}>
                    <Text style={styles.routeTitle} numberOfLines={1}>{route.origin} <Text style={styles.arrow}>→</Text> {route.destination}</Text>
                    <Text style={styles.reference}>{booking.booking_reference || booking.reference || booking.id?.slice(0, 8).toUpperCase()}</Text>
                  </View>
                  <View style={[styles.statusPill, status === 'CONFIRMED' && styles.confirmedPill, status === 'CANCELLED' && styles.cancelledPill]}>
                    <Text style={[styles.statusText, status === 'CONFIRMED' && styles.confirmedText]}>{status}</Text>
                  </View>
                </View>
                <View style={styles.cardMeta}>
                  <View style={styles.meta}><CalendarDays size={13} color={colors.textMuted} /><Text style={styles.metaText}>{booking.trip_date || booking.departure_date || booking.trip?.departure_date || t('datePending')}</Text></View>
                  <View style={styles.meta}><TicketCheck size={13} color={colors.textMuted} /><Text style={styles.metaText}>{t('seatLabel')} {booking.seat_numbers?.join(', ') || booking.seat_number || '—'}</Text></View>
                </View>
                <View style={styles.cardBottom}>
                  <Text style={styles.price}>{Number(booking.total_price || 0).toLocaleString()} ETB</Text>
                  <View style={styles.detailsLink}><Text style={styles.detailsText}>{t('viewDetails')}</Text><ArrowRight size={14} color={colors.primaryLight} /></View>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
      <PrimaryButton title={t('refreshBookings')} secondary onPress={() => loadBookings(true)} loading={refreshing} />
    </PassengerScreen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  listLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '700', marginBottom: 2 },
  card: { padding: 14, borderRadius: 16, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, gap: 13 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  icon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: 'rgba(20,184,166,.12)' },
  routeCopy: { flex: 1 },
  routeTitle: { color: colors.textPrimary, fontSize: 12, fontWeight: '800' },
  arrow: { color: colors.primaryLight },
  reference: { color: colors.textMuted, fontSize: 10, marginTop: 4 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: 'rgba(245,158,11,.12)' },
  confirmedPill: { backgroundColor: 'rgba(16,185,129,.12)' },
  cancelledPill: { backgroundColor: 'rgba(239,68,68,.12)' },
  statusText: { color: colors.warning, fontSize: 8, fontWeight: '900' },
  confirmedText: { color: colors.success },
  cardMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { color: colors.textSecondary, fontSize: 10 },
  cardBottom: { paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  price: { color: colors.accentLight, fontSize: 14, fontWeight: '900' },
  detailsLink: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  detailsText: { color: colors.primaryLight, fontSize: 11, fontWeight: '700' },
});
