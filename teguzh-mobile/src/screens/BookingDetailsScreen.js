import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { cancelBooking, confirmPayment, getBooking, payForBooking } from '../services/passenger';
import { openChapaCheckout } from '../services/chapaCheckout';
import { colors } from '../theme/colors';
import { LoadingState, Notice, PageHeader, Panel, PassengerScreen, PrimaryButton } from '../components/PassengerUI';

export default function BookingDetailsScreen({ navigation, route }) {
  const bookingId = route.params?.bookingId;
  const { user } = useAuth();
  const { t } = useLang();
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const pendingTransactionReference = useRef(route.params?.transactionReference || null);
  const confirmingPayment = useRef(false);

  const loadBooking = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      setBooking(await getBooking(bookingId));
    } catch (requestError) {
      setError(requestError.message || t('couldNotLoadBooking'));
    } finally {
      setLoading(false);
    }
  }, [bookingId, t, user]);

  useFocusEffect(useCallback(() => { loadBooking(); }, [loadBooking]));

  const verifyPayment = useCallback(async (transactionReference) => {
    if (!transactionReference || confirmingPayment.current) return;
    confirmingPayment.current = true;
    setWorking(true);
    setError('');
    try {
      const result = await confirmPayment(transactionReference);
      const paymentStatus = String(result?.payment_status || '').toUpperCase();
      if (['COMPLETED', 'FAILED'].includes(paymentStatus)) {
        pendingTransactionReference.current = null;
      }
      await loadBooking();
      setNotice(paymentStatus === 'COMPLETED'
        ? t('paymentConfirmed')
        : paymentStatus === 'FAILED'
          ? t('paymentFailed')
          : t('paymentStillVerifying'));
    } catch (requestError) {
      setError(requestError.message || t('couldNotVerifyPayment'));
    } finally {
      confirmingPayment.current = false;
      setWorking(false);
    }
  }, [loadBooking, t]);

  useEffect(() => {
    if (route.params?.verifyPaymentOnEntry) {
      verifyPayment(pendingTransactionReference.current);
    }
  }, [route.params?.verifyPaymentOnEntry, verifyPayment]);

  const pay = async () => {
    setWorking(true);
    setError('');
    try {
      const result = await payForBooking(bookingId);
      const checkoutUrl = result?.checkout_url || result?.checkoutUrl || result?.payment_url;
      const transactionReference = result?.transaction_reference;
      if (!checkoutUrl || !transactionReference) {
        throw new Error(t('checkoutDetailsMissing'));
      }
      pendingTransactionReference.current = transactionReference;
      setNotice(t('secureCheckoutMessage'));
      await openChapaCheckout(checkoutUrl);
      await verifyPayment(transactionReference);
    } catch (requestError) {
      setError(requestError.message || t('couldNotStartPayment'));
    } finally {
      setWorking(false);
    }
  };

  const cancel = () => {
    Alert.alert(t('cancelReservationTitle'), t('cancelReservationMessage'), [
      { text: t('keepBooking'), style: 'cancel' },
      {
        text: t('cancelReservation'),
        style: 'destructive',
        onPress: async () => {
          setWorking(true);
          setError('');
          try {
            await cancelBooking(bookingId);
            setNotice(t('reservationCancelled'));
            await loadBooking();
          } catch (requestError) {
            setError(requestError.message || t('couldNotCancelBooking'));
          } finally {
            setWorking(false);
          }
        },
      },
    ]);
  };

  if (loading) return <PassengerScreen><PageHeader title={t('booking')} onBack={() => navigation.goBack()} /><LoadingState label={t('loadingReservation')} /></PassengerScreen>;

  if (!booking) {
    return <PassengerScreen><PageHeader title={t('booking')} onBack={() => navigation.goBack()} /><Notice message={error || t('bookingNotFound')} error /><PrimaryButton title={t('tryAgain')} onPress={loadBooking} /></PassengerScreen>;
  }

  const trip = booking.trip || {};
  const origin = booking.origin || trip.origin || trip.schedule?.route?.origin || t('departureCity');
  const destination = booking.destination || trip.destination || trip.schedule?.route?.destination || t('destinationCity');
  const status = String(booking.booking_status || booking.status || 'PENDING').toUpperCase();
  const paymentStatus = String(booking.payment?.payment_status || booking.payment_status || 'PENDING').toUpperCase();
  const canCancel = !['CANCELLED', 'COMPLETED'].includes(status);

  return (
    <PassengerScreen>
      <PageHeader title={t('bookingDetails')} subtitle={booking.booking_reference || booking.reference || booking.id} onBack={() => navigation.goBack()} />
      <Notice message={error} error />
      <Notice message={notice} />
      <Panel style={styles.hero}>
        <Text style={styles.status}>{status}</Text>
        <Text style={styles.route}>{origin}{'\n'}<Text style={styles.arrow}>{t('routeTo')}</Text> {destination}</Text>
        <Text style={styles.ref}>{t('reference')} · {booking.booking_reference || booking.reference || booking.id}</Text>
      </Panel>
      <Panel style={styles.panel}>
        <Text style={styles.heading}>{t('journey')}</Text>
        <Info label={t('travelDate')} value={booking.trip_date || booking.departure_date || trip.departure_date || t('datePending')} />
        <Info label={t('departure')} value={String(booking.departure_time || trip.departure_time || trip.schedule?.departure_time || '—').slice(0, 5)} />
        <Info label={t('seats')} value={booking.seat_numbers?.join(', ') || booking.seat_number || '—'} />
        <Info label={t('boardingCity')} value={booking.boarding_city || trip.origin || '—'} />
        <Info label={t('operator')} value={booking.company_name || trip.company_name || trip.bus?.company?.company_name || '—'} />
      </Panel>
      <Panel style={styles.panel}>
        <Text style={styles.heading}>{t('payment')}</Text>
        <Info label={t('status')} value={paymentStatus} />
        <Info label={t('method')} value={booking.payment?.payment_method || booking.payment_method || 'CHAPA'} />
        <Info label={t('amount')} value={`${Number(booking.total_price || booking.payment?.amount || 0).toLocaleString()} ETB`} />
        {booking.ticket?.id ? <Info label={t('ticket')} value={booking.ticket.ticket_number || t('issued')} /> : null}
      </Panel>
      <PrimaryButton title={t('refreshBookingStatus')} secondary onPress={loadBooking} loading={loading} />
      {paymentStatus !== 'COMPLETED' && status !== 'CANCELLED' ? <PrimaryButton title={t('paySecurely')} onPress={pay} loading={working} /> : null}
      {booking.ticket?.id ? (
        <PrimaryButton title={t('openBoardingTicket')} secondary onPress={() => navigation.navigate('TicketDetails', { ticketId: booking.ticket.id })} />
      ) : null}
      {String(booking.trip_status || trip.trip_status || '').toUpperCase() === 'EN_ROUTE' ? (
        <PrimaryButton title={t('trackThisBus')} secondary onPress={() => navigation.navigate('Tracking', { tripId: booking.trip_id || trip.id })} />
      ) : null}
      {String(booking.trip_status || trip.trip_status || '').toUpperCase() === 'COMPLETED' ? (
        <PrimaryButton title={t('rateTrip')} secondary onPress={() => navigation.navigate('Feedback', { tripId: booking.trip_id || trip.id })} />
      ) : null}
      {canCancel ? <PrimaryButton title={t('cancelBooking')} secondary onPress={cancel} loading={working} /> : null}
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
