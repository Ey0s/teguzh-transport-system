import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { BusFront, CalendarDays, Check, Clock3, MapPin, ShieldCheck } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { createBooking, getSeatMap, getTripDetails, payForBooking } from '../services/passenger';
import { openChapaCheckout } from '../services/chapaCheckout';
import { colors } from '../theme/colors';
import { EmptyState, LoadingState, Notice, PageHeader, Panel, PassengerScreen, PrimaryButton } from '../components/PassengerUI';

const seatNumber = (seat, index) => Number(seat.seat_number ?? seat.number ?? index + 1);
const unavailable = (seat) => !['AVAILABLE', 'OPEN', ''].includes(String(seat.status || 'AVAILABLE').toUpperCase());

export default function TripDetailsScreen({ navigation, route }) {
  const { tripId } = route.params || {};
  const { user } = useAuth();
  const { t } = useLang();
  const [trip, setTrip] = useState(null);
  const [seatMap, setSeatMap] = useState(null);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [boardingCity, setBoardingCity] = useState('');
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadTrip = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [tripData, seatData] = await Promise.all([getTripDetails(tripId), getSeatMap(tripId)]);
      setTrip(tripData || null);
      setSeatMap(seatData || null);
    } catch (requestError) {
      setError(requestError.message || t('tripUnavailableHelp'));
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => { loadTrip(); }, [loadTrip]);

  const seats = useMemo(() => {
    if (Array.isArray(seatMap?.seats) && seatMap.seats.length) return seatMap.seats;
    const capacity = Number(seatMap?.capacity || trip?.capacity || 0);
    return Array.from({ length: capacity }, (_, index) => ({ number: index + 1, status: 'AVAILABLE' }));
  }, [seatMap, trip]);
  const price = Number(trip?.price || trip?.schedule?.price || 0);
  const origin = trip?.origin || trip?.schedule?.route?.origin || 'Departure';
  const destination = trip?.destination || trip?.schedule?.route?.destination || 'Destination';
  const departureTime = trip?.departure_time || trip?.schedule?.departure_time || '';
  const departureDate = trip?.departure_date || trip?.trip_date || '';

  const toggleSeat = (number) => {
    setSelectedSeats((current) => {
      if (current.includes(number)) return current.filter((value) => value !== number);
      if (current.length >= 8) {
        setNotice(t('maxSeatsNotice'));
        return current;
      }
      setNotice('');
      return [...current, number];
    });
  };

  const reserveSeats = async () => {
    if (!user) {
      navigation.navigate('Login');
      return;
    }
    if (!selectedSeats.length) {
      setError(t('selectSeatToContinue'));
      return;
    }
    if (!boardingCity.trim()) {
      setError(t('enterBoardingCity'));
      return;
    }
    setWorking(true);
    setError('');
    setNotice('');
    try {
      const created = await createBooking({
        tripId,
        seats: [...selectedSeats].sort((a, b) => a - b),
        boardingCity: boardingCity.trim(),
      });
      if (!created?.id) throw new Error(t('reservationDetailsMissing'));
      setBooking(created);
      setNotice(t('seatReserved'));
    } catch (requestError) {
      setError(requestError.message || t('couldNotReserveSeats'));
    } finally {
      setWorking(false);
    }
  };

  const continueToPayment = async () => {
    setWorking(true);
    setError('');
    try {
      const payment = await payForBooking(booking.id);
      const checkoutUrl = payment?.checkout_url || payment?.checkoutUrl || payment?.payment_url;
      const transactionReference = payment?.transaction_reference;
      if (!checkoutUrl || !transactionReference) {
        throw new Error(t('checkoutDetailsMissing'));
      }
      await openChapaCheckout(checkoutUrl);
      navigation.navigate('BookingDetails', {
        bookingId: booking.id,
        transactionReference,
        verifyPaymentOnEntry: true,
      });
    } catch (requestError) {
      setError(requestError.message || t('couldNotStartPayment'));
    } finally {
      setWorking(false);
    }
  };

  if (loading) {
    return <PassengerScreen><PageHeader title={t('tripDetails')} onBack={() => navigation.goBack()} /><LoadingState label={t('loadingTripSeats')} /></PassengerScreen>;
  }

  if (!trip) {
    return (
      <PassengerScreen>
        <PageHeader title={t('tripDetails')} onBack={() => navigation.goBack()} />
        <Notice message={error} error />
        <EmptyState title={t('tripUnavailable')} detail={t('tripUnavailableHelp')} action={t('tryAgain')} onAction={loadTrip} />
      </PassengerScreen>
    );
  }

  return (
    <PassengerScreen>
      <PageHeader title={t('selectSeats')} subtitle={`${origin} → ${destination}`} onBack={() => navigation.goBack()} />
      <Notice message={error} error />
      <Notice message={notice} />
      <Panel style={styles.tripCard}>
        <View style={styles.tripTop}>
          <View style={styles.busIcon}><BusFront size={18} color={colors.primaryLight} /></View>
          <View style={styles.tripCompany}>
            <Text style={styles.companyName}>{trip.company_name || trip.bus?.company?.company_name || t('operator')}</Text>
            <Text style={styles.tripStatus}>{String(trip.trip_status || 'SCHEDULED').replaceAll('_', ' ')}</Text>
          </View>
          <Text style={styles.price}>{price.toLocaleString()} ETB</Text>
        </View>
        <View style={styles.route}>
          <View style={styles.stop}>
            <Text style={styles.time}>{String(departureTime).slice(0, 5) || '—'}</Text>
            <Text style={styles.city}>{origin}</Text>
          </View>
          <View style={styles.routeLine}><View /><View /><View /></View>
          <View style={[styles.stop, styles.destination]}>
            <Text style={styles.time}>{String(trip.arrival_time || trip.schedule?.arrival_time || '').slice(0, 5) || '—'}</Text>
            <Text style={styles.city}>{destination}</Text>
          </View>
        </View>
        <View style={styles.metaRow}>
          <View style={styles.metaItem}><CalendarDays size={14} color={colors.accentLight} /><Text style={styles.metaText}>{departureDate || t('datePending')}</Text></View>
          <View style={styles.metaItem}><Clock3 size={14} color={colors.accentLight} /><Text style={styles.metaText}>{trip.bus_type || trip.bus?.bus_type || t('coach')}</Text></View>
          <View style={styles.metaItem}><MapPin size={14} color={colors.accentLight} /><Text style={styles.metaText}>{trip.plate_number || trip.bus?.plate_number || t('intercity')}</Text></View>
        </View>
      </Panel>

      <Panel>
        <View style={styles.sectionHeading}>
          <View><Text style={styles.sectionTitle}>{t('selectSeats')}</Text><Text style={styles.helper}>{t('seatTapHelp')}</Text></View>
          <View style={styles.legend}><View style={styles.legendDot} /><Text style={styles.helper}>{t('available')}</Text></View>
        </View>
        {!seats.length ? (
          <Text style={styles.helper}>{t('seatAvailabilityUnavailable')}</Text>
        ) : (
          <View style={styles.seatGrid}>
            {seats.map((seat, index) => {
              const number = seatNumber(seat, index);
              const blocked = unavailable(seat);
              const selected = selectedSeats.includes(number);
              return (
                <TouchableOpacity
                  key={number}
                  style={[styles.seat, blocked && styles.seatBlocked, selected && styles.seatSelected]}
                  onPress={() => !blocked && toggleSeat(number)}
                  disabled={blocked || Boolean(booking)}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('seatLabel')} ${number}${blocked ? `, ${t('notAvailable')}` : selected ? `, ${t('selected')}` : `, ${t('available')}`}`}
                >
                  {selected ? <Check size={14} color={colors.textInverse} /> : <Text style={[styles.seatText, blocked && styles.blockedText]}>{number}</Text>}
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </Panel>

      <Panel style={styles.boardingPanel}>
        <Text style={styles.sectionTitle}>{t('whereBoard')}</Text>
        <Text style={styles.helper}>{t('boardingCityHelp')}</Text>
        <TextInput
          accessibilityLabel={t('boardingCity')}
          style={styles.cityInput}
          value={boardingCity}
          onChangeText={setBoardingCity}
          placeholder={t('boardingCityPlaceholder')}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="words"
          maxLength={150}
          editable={!booking}
        />
      </Panel>

      <Panel style={styles.summary}>
        <View style={styles.summaryTitleRow}>
          <ShieldCheck size={17} color={colors.primaryLight} />
          <Text style={styles.sectionTitle}>{booking ? t('reservationCreated') : t('fareSummary')}</Text>
        </View>
        {booking ? (
          <>
            <Text style={styles.summaryLine}>{t('reference')} · {booking.booking_reference || booking.reference || booking.id.slice(0, 8).toUpperCase()}</Text>
            <Text style={styles.summaryLine}>{t('boardingCity')} · {booking.boarding_city || boardingCity}</Text>
            <Text style={styles.summaryLine}>{t('seats')} · {booking.seat_numbers?.join(', ') || selectedSeats.join(', ')}</Text>
            <PrimaryButton title={t('continueToChapa')} onPress={continueToPayment} loading={working} />
            <PrimaryButton title={t('viewBooking')} onPress={() => navigation.navigate('BookingDetails', { bookingId: booking.id })} secondary />
          </>
        ) : (
          <>
            <Text style={styles.summaryLine}>{t('seatsSelected')} · {selectedSeats.length ? [...selectedSeats].sort((a, b) => a - b).join(', ') : t('none')}</Text>
            <Text style={styles.summaryLine}>{t('boardingCity')} · {boardingCity.trim() || t('enterBoardingCityAbove')}</Text>
            <View style={styles.totalRow}><Text style={styles.totalLabel}>{t('total')}</Text><Text style={styles.total}>{(price * selectedSeats.length).toLocaleString()} ETB</Text></View>
            <PrimaryButton title={user ? t('reserveSeats') : t('signInToReserve')} onPress={reserveSeats} loading={working} disabled={!seats.length || !boardingCity.trim()} />
          </>
        )}
      </Panel>
    </PassengerScreen>
  );
}

const styles = StyleSheet.create({
  tripCard: { gap: 16 },
  tripTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  busIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: 'rgba(20,184,166,.12)' },
  tripCompany: { flex: 1 },
  companyName: { color: colors.textPrimary, fontSize: 13, fontWeight: '800' },
  tripStatus: { color: colors.textMuted, fontSize: 10, marginTop: 3 },
  price: { color: colors.accentLight, fontSize: 14, fontWeight: '800' },
  route: { flexDirection: 'row', alignItems: 'center' },
  stop: { flex: 1 },
  destination: { alignItems: 'flex-end' },
  time: { color: colors.textPrimary, fontSize: 20, fontWeight: '800' },
  city: { color: colors.textSecondary, fontSize: 11, marginTop: 3 },
  routeLine: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { color: colors.textSecondary, fontSize: 10 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  sectionTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: '800' },
  helper: { color: colors.textMuted, fontSize: 11, marginTop: 4 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.bgCardHover, borderWidth: 1, borderColor: colors.borderLight },
  seatGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, justifyContent: 'center' },
  seat: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: colors.bgCardHover, borderWidth: 1, borderColor: colors.borderLight },
  seatBlocked: { backgroundColor: colors.seatOccupied, opacity: 0.65 },
  seatSelected: { backgroundColor: colors.primaryLight, borderColor: colors.primaryLight },
  seatText: { color: colors.textPrimary, fontSize: 12, fontWeight: '700' },
  blockedText: { color: colors.textMuted },
  summary: { gap: 12 },
  boardingPanel: { gap: 8 },
  cityInput: { borderWidth: 1, borderColor: colors.borderLight, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, color: colors.textPrimary, backgroundColor: colors.bgCardHover, fontSize: 13 },
  summaryTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  summaryLine: { color: colors.textSecondary, fontSize: 12 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
  totalLabel: { color: colors.textSecondary, fontSize: 13 },
  total: { color: colors.accentLight, fontSize: 19, fontWeight: '900' },
});
