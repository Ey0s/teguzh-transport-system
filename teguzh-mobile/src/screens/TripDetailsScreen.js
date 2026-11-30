import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { BusFront, CalendarDays, Check, Clock3, MapPin, ShieldCheck } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { createBooking, getSeatMap, getTripDetails, payForBooking } from '../services/passenger';
import { colors } from '../theme/colors';
import { EmptyState, LoadingState, Notice, PageHeader, Panel, PassengerScreen, PrimaryButton } from '../components/PassengerUI';

const seatNumber = (seat, index) => Number(seat.seat_number ?? seat.number ?? index + 1);
const unavailable = (seat) => !['AVAILABLE', 'OPEN', ''].includes(String(seat.status || 'AVAILABLE').toUpperCase());

export default function TripDetailsScreen({ navigation, route }) {
  const { tripId } = route.params || {};
  const { user } = useAuth();
  const [trip, setTrip] = useState(null);
  const [seatMap, setSeatMap] = useState(null);
  const [selectedSeats, setSelectedSeats] = useState([]);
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
      setError(requestError.message || 'Could not load this trip.');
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
        setNotice('You can reserve up to 8 seats at a time.');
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
      setError('Select at least one available seat to continue.');
      return;
    }
    setWorking(true);
    setError('');
    setNotice('');
    try {
      const created = await createBooking({ tripId, seats: [...selectedSeats].sort((a, b) => a - b) });
      if (!created?.id) throw new Error('The server did not return the reservation details.');
      setBooking(created);
      setNotice('Seat reserved. Continue to secure checkout to confirm your ticket.');
    } catch (requestError) {
      setError(requestError.message || 'Could not reserve those seats. Please check availability and retry.');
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
      if (checkoutUrl) {
        await Linking.openURL(checkoutUrl);
        navigation.navigate('BookingDetails', { bookingId: booking.id });
      } else {
        setNotice('Payment was started. Refresh your booking history to check its status.');
      }
    } catch (requestError) {
      setError(requestError.message || 'Could not start payment. Your reservation is still available in My trips.');
    } finally {
      setWorking(false);
    }
  };

  if (loading) {
    return <PassengerScreen><PageHeader title="Trip details" onBack={() => navigation.goBack()} /><LoadingState label="Loading trip and live seat availability…" /></PassengerScreen>;
  }

  if (!trip) {
    return (
      <PassengerScreen>
        <PageHeader title="Trip details" onBack={() => navigation.goBack()} />
        <Notice message={error} error />
        <EmptyState title="Trip unavailable" detail="This trip could not be loaded. It may have sold out or been removed." action="Try again" onAction={loadTrip} />
      </PassengerScreen>
    );
  }

  return (
    <PassengerScreen>
      <PageHeader title="Choose your seats" subtitle={`${origin} to ${destination}`} onBack={() => navigation.goBack()} />
      <Notice message={error} error />
      <Notice message={notice} />
      <Panel style={styles.tripCard}>
        <View style={styles.tripTop}>
          <View style={styles.busIcon}><BusFront size={18} color={colors.primaryLight} /></View>
          <View style={styles.tripCompany}>
            <Text style={styles.companyName}>{trip.company_name || trip.bus?.company?.company_name || 'Teguzh operator'}</Text>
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
          <View style={styles.metaItem}><CalendarDays size={14} color={colors.accentLight} /><Text style={styles.metaText}>{departureDate || 'Date not listed'}</Text></View>
          <View style={styles.metaItem}><Clock3 size={14} color={colors.accentLight} /><Text style={styles.metaText}>{trip.bus_type || trip.bus?.bus_type || 'Coach'}</Text></View>
          <View style={styles.metaItem}><MapPin size={14} color={colors.accentLight} /><Text style={styles.metaText}>{trip.plate_number || trip.bus?.plate_number || 'Intercity'}</Text></View>
        </View>
      </Panel>

      <Panel>
        <View style={styles.sectionHeading}>
          <View><Text style={styles.sectionTitle}>Select seats</Text><Text style={styles.helper}>Tap up to 8 available seats</Text></View>
          <View style={styles.legend}><View style={styles.legendDot} /><Text style={styles.helper}>Available</Text></View>
        </View>
        {!seats.length ? (
          <Text style={styles.helper}>Seat availability is not available for this trip.</Text>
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
                  accessibilityLabel={`Seat ${number}${blocked ? ', unavailable' : selected ? ', selected' : ', available'}`}
                >
                  {selected ? <Check size={14} color={colors.textInverse} /> : <Text style={[styles.seatText, blocked && styles.blockedText]}>{number}</Text>}
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </Panel>

      <Panel style={styles.summary}>
        <View style={styles.summaryTitleRow}>
          <ShieldCheck size={17} color={colors.primaryLight} />
          <Text style={styles.sectionTitle}>{booking ? 'Reservation created' : 'Fare summary'}</Text>
        </View>
        {booking ? (
          <>
            <Text style={styles.summaryLine}>Reference · {booking.booking_reference || booking.reference || booking.id.slice(0, 8).toUpperCase()}</Text>
            <Text style={styles.summaryLine}>Seats · {booking.seat_numbers?.join(', ') || selectedSeats.join(', ')}</Text>
            <PrimaryButton title="Continue to Chapa" onPress={continueToPayment} loading={working} />
            <PrimaryButton title="View booking" onPress={() => navigation.navigate('BookingDetails', { bookingId: booking.id })} secondary />
          </>
        ) : (
          <>
            <Text style={styles.summaryLine}>Seats selected · {selectedSeats.length ? [...selectedSeats].sort((a, b) => a - b).join(', ') : 'None'}</Text>
            <View style={styles.totalRow}><Text style={styles.totalLabel}>Total</Text><Text style={styles.total}>{(price * selectedSeats.length).toLocaleString()} ETB</Text></View>
            <PrimaryButton title={user ? 'Reserve seats' : 'Sign in to reserve'} onPress={reserveSeats} loading={working} disabled={!seats.length} />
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
  summaryTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  summaryLine: { color: colors.textSecondary, fontSize: 12 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
  totalLabel: { color: colors.textSecondary, fontSize: 13 },
  total: { color: colors.accentLight, fontSize: 19, fontWeight: '900' },
});
