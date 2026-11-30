import React, { useCallback, useState } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { cancelBooking, getBooking, payForBooking } from '../services/passenger';
import { colors } from '../theme/colors';
import { LoadingState, Notice, PageHeader, Panel, PassengerScreen, PrimaryButton } from '../components/PassengerUI';

export default function BookingDetailsScreen({ navigation, route }) {
  const bookingId = route.params?.bookingId;
  const { user } = useAuth();
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadBooking = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      setBooking(await getBooking(bookingId));
    } catch (requestError) {
      setError(requestError.message || 'Could not load this booking.');
    } finally {
      setLoading(false);
    }
  }, [bookingId, user]);

  useFocusEffect(useCallback(() => { loadBooking(); }, [loadBooking]));

  const pay = async () => {
    setWorking(true);
    setError('');
    try {
      const result = await payForBooking(bookingId);
      const checkoutUrl = result?.checkout_url || result?.checkoutUrl || result?.payment_url;
      if (checkoutUrl) await Linking.openURL(checkoutUrl);
      else setNotice('Payment was started. Refresh this booking after completing checkout.');
      await loadBooking();
    } catch (requestError) {
      setError(requestError.message || 'Could not start payment.');
    } finally {
      setWorking(false);
    }
  };

  const cancel = () => {
    Alert.alert('Cancel this reservation?', 'Cancellation may trigger the applicable refund policy.', [
      { text: 'Keep booking', style: 'cancel' },
      {
        text: 'Cancel reservation',
        style: 'destructive',
        onPress: async () => {
          setWorking(true);
          setError('');
          try {
            await cancelBooking(bookingId);
            setNotice('Reservation cancelled.');
            await loadBooking();
          } catch (requestError) {
            setError(requestError.message || 'Could not cancel this booking.');
          } finally {
            setWorking(false);
          }
        },
      },
    ]);
  };

  if (loading) return <PassengerScreen><PageHeader title="Booking" onBack={() => navigation.goBack()} /><LoadingState label="Loading reservation…" /></PassengerScreen>;

  if (!booking) {
    return <PassengerScreen><PageHeader title="Booking" onBack={() => navigation.goBack()} /><Notice message={error || 'Booking not found.'} error /><PrimaryButton title="Try again" onPress={loadBooking} /></PassengerScreen>;
  }

  const trip = booking.trip || {};
  const origin = booking.origin || trip.origin || trip.schedule?.route?.origin || 'Departure';
  const destination = booking.destination || trip.destination || trip.schedule?.route?.destination || 'Destination';
  const status = String(booking.booking_status || booking.status || 'PENDING').toUpperCase();
  const paymentStatus = String(booking.payment?.payment_status || booking.payment_status || 'PENDING').toUpperCase();
  const canCancel = !['CANCELLED', 'COMPLETED'].includes(status);

  return (
    <PassengerScreen>
      <PageHeader title="Booking details" subtitle={booking.booking_reference || booking.reference || booking.id} onBack={() => navigation.goBack()} />
      <Notice message={error} error />
      <Notice message={notice} />
      <Panel style={styles.hero}>
        <Text style={styles.status}>{status}</Text>
        <Text style={styles.route}>{origin}{'\n'}<Text style={styles.arrow}>to</Text> {destination}</Text>
        <Text style={styles.ref}>Booking reference · {booking.booking_reference || booking.reference || booking.id}</Text>
      </Panel>
      <Panel style={styles.panel}>
        <Text style={styles.heading}>Journey</Text>
        <Info label="Travel date" value={booking.trip_date || booking.departure_date || trip.departure_date || 'Not listed'} />
        <Info label="Departure" value={String(booking.departure_time || trip.departure_time || trip.schedule?.departure_time || '—').slice(0, 5)} />
        <Info label="Seats" value={booking.seat_numbers?.join(', ') || booking.seat_number || '—'} />
        <Info label="Operator" value={booking.company_name || trip.company_name || trip.bus?.company?.company_name || '—'} />
      </Panel>
      <Panel style={styles.panel}>
        <Text style={styles.heading}>Payment</Text>
        <Info label="Status" value={paymentStatus} />
        <Info label="Method" value={booking.payment?.payment_method || booking.payment_method || 'CHAPA'} />
        <Info label="Amount" value={`${Number(booking.total_price || booking.payment?.amount || 0).toLocaleString()} ETB`} />
        {booking.ticket?.id ? <Info label="Ticket" value={booking.ticket.ticket_number || 'Issued'} /> : null}
      </Panel>
      <PrimaryButton title="Refresh booking status" secondary onPress={loadBooking} loading={loading} />
      {paymentStatus !== 'COMPLETED' && status !== 'CANCELLED' ? <PrimaryButton title="Pay securely with Chapa" onPress={pay} loading={working} /> : null}
      {booking.ticket?.id ? (
        <PrimaryButton title="Open boarding ticket" secondary onPress={() => navigation.navigate('TicketDetails', { ticketId: booking.ticket.id })} />
      ) : null}
      {String(booking.trip_status || trip.trip_status || '').toUpperCase() === 'EN_ROUTE' ? (
        <PrimaryButton title="Track this bus" secondary onPress={() => navigation.navigate('Tracking', { tripId: booking.trip_id || trip.id })} />
      ) : null}
      {String(booking.trip_status || trip.trip_status || '').toUpperCase() === 'COMPLETED' ? (
        <PrimaryButton title="Rate this trip" secondary onPress={() => navigation.navigate('Feedback', { tripId: booking.trip_id || trip.id })} />
      ) : null}
      {canCancel ? <PrimaryButton title="Cancel booking" secondary onPress={cancel} loading={working} /> : null}
    </PassengerScreen>
  );
}

function Info({ label, value }) {
  return <View style={styles.info}><Text style={styles.infoLabel}>{label}</Text><Text style={styles.infoValue}>{String(value)}</Text></View>;
}

const styles = StyleSheet.create({
  hero: { gap: 10, backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  status: { alignSelf: 'flex-start', color: '#A8E5C5', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  route: { color: '#FFFFFF', fontSize: 22, lineHeight: 30, fontWeight: '900' },
  arrow: { color: '#F6C36D', fontSize: 13, fontWeight: '700' },
  ref: { color: 'rgba(255,255,255,0.68)', fontSize: 10 },
  panel: { gap: 12 },
  heading: { color: colors.textPrimary, fontSize: 14, fontWeight: '800', marginBottom: 2 },
  info: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  infoLabel: { color: colors.textMuted, fontSize: 11 },
  infoValue: { flex: 1, color: colors.textSecondary, fontSize: 11, textAlign: 'right', fontWeight: '600' },
});
