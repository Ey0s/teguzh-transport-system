import React, { useCallback, useState } from 'react';
import { RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ArrowRight, BusFront, CalendarDays, TicketCheck } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { getMyBookings } from '../services/passenger';
import { colors } from '../theme/colors';
import { EmptyState, LoadingState, Notice, PageHeader, Panel, PassengerScreen, PrimaryButton } from '../components/PassengerUI';

function getRoute(booking) {
  const trip = booking.trip || {};
  return {
    origin: booking.origin || trip.origin || trip.schedule?.route?.origin || 'Departure',
    destination: booking.destination || trip.destination || trip.schedule?.route?.destination || 'Destination',
  };
}

export default function BookingsScreen({ navigation }) {
  const { user } = useAuth();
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
      setError(requestError.message || 'Could not load your bookings.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useFocusEffect(useCallback(() => {
    loadBookings();
  }, [loadBookings]));

  return (
    <PassengerScreen>
      <PageHeader title="My trips" subtitle="Manage your reservations and travel plans." />
      {error ? <Notice message={error} error /> : null}
      {!user ? (
        <EmptyState
          title="Sign in to see your trips"
          detail="Your bookings and payment status will appear here."
          action="Sign in"
          onAction={() => navigation.getParent()?.navigate('Login')}
        />
      ) : loading ? (
        <LoadingState label="Loading your reservations…" />
      ) : bookings.length === 0 ? (
        <EmptyState title="No trips booked yet" detail="Search for a route and reserve your first seat." action="Explore trips" onAction={() => navigation.navigate('Home')} />
      ) : (
        <View style={styles.list}>
          <Text style={styles.listLabel}>{bookings.length} {bookings.length === 1 ? 'reservation' : 'reservations'}</Text>
          {bookings.map((booking) => {
            const route = getRoute(booking);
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
                  <View style={styles.meta}><CalendarDays size={13} color={colors.textMuted} /><Text style={styles.metaText}>{booking.trip_date || booking.departure_date || booking.trip?.departure_date || 'Date pending'}</Text></View>
                  <View style={styles.meta}><TicketCheck size={13} color={colors.textMuted} /><Text style={styles.metaText}>Seat {booking.seat_numbers?.join(', ') || booking.seat_number || '—'}</Text></View>
                </View>
                <View style={styles.cardBottom}>
                  <Text style={styles.price}>{Number(booking.total_price || 0).toLocaleString()} ETB</Text>
                  <View style={styles.detailsLink}><Text style={styles.detailsText}>View details</Text><ArrowRight size={14} color={colors.primaryLight} /></View>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
      <PrimaryButton title="Refresh bookings" secondary onPress={() => loadBookings(true)} loading={refreshing} />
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
