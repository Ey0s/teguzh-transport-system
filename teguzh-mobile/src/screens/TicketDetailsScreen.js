import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { TicketCheck } from 'lucide-react-native';
import QRCode from 'react-native-qrcode-svg';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { getTicket } from '../services/passenger';
import { colors } from '../theme/colors';
import { LoadingState, Notice, PageHeader, Panel, PassengerScreen, PrimaryButton } from '../components/PassengerUI';

export default function TicketDetailsScreen({ navigation, route }) {
  const ticketId = route.params?.ticketId;
  const { user } = useAuth();
  const { t } = useLang();
  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadTicket = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      setTicket(await getTicket(ticketId));
    } catch (requestError) {
      setError(requestError.message || t('couldNotLoadTicket'));
    } finally {
      setLoading(false);
    }
  }, [t, ticketId, user]);

  useFocusEffect(useCallback(() => { loadTicket(); }, [loadTicket]));

  if (loading) return <PassengerScreen><PageHeader title={t('boardingPass')} onBack={() => navigation.goBack()} /><LoadingState label={t('loadingTicket')} /></PassengerScreen>;
  if (!ticket) return <PassengerScreen><PageHeader title={t('boardingPass')} onBack={() => navigation.goBack()} /><Notice message={error || t('ticketNotFound')} error /><PrimaryButton title={t('tryAgain')} onPress={loadTicket} /></PassengerScreen>;

  const routeInfo = ticket.booking?.trip?.schedule?.route || {};
  const origin = ticket.origin || routeInfo.origin || t('departureCity');
  const destination = ticket.destination || routeInfo.destination || t('destinationCity');

  return (
    <PassengerScreen>
      <PageHeader title={t('boardingPass')} subtitle={ticket.ticket_number || ''} onBack={() => navigation.goBack()} />
      <Panel style={styles.ticket}>
        <View style={styles.icon}><TicketCheck size={25} color={colors.primaryLight} /></View>
        <Text style={styles.status}>{String(ticket.status || 'ACTIVE').toUpperCase()}</Text>
        <Text style={styles.route}>{origin}</Text>
        <Text style={styles.to}>{t('to')}</Text>
        <Text style={styles.route}>{destination}</Text>
        <Text style={styles.number}>{ticket.ticket_number || ticket.id}</Text>
      </Panel>
      <Panel style={styles.details}>
        <Info label={t('travelDate')} value={ticket.departure_date || ticket.trip_date || t('booking')} />
        <Info label={t('departure')} value={String(ticket.departure_time || '').slice(0, 5) || '—'} />
        <Info label={t('seatLabel')} value={ticket.seat_numbers?.join(', ') || ticket.seat_number || '—'} />
        <Info label={t('boardingCity')} value={ticket.boarding_city || '—'} />
        <Info label={t('operator')} value={ticket.company_name || '—'} />
        <Info label={t('busPlate')} value={ticket.plate_number || '—'} />
      </Panel>
      {ticket.qr_code || ticket.ticket_number ? (
        <Panel style={styles.qrPanel}>
          <Text style={styles.qrTitle}>{t('boardingVerificationCode')}</Text>
          <View style={styles.qrCodeWrap}>
            <QRCode value={ticket.qr_code || ticket.ticket_number} size={190} backgroundColor="#FFFFFF" color="#0B1120" />
          </View>
          <Text selectable style={styles.qrCode}>{ticket.ticket_number}</Text>
          <Text style={styles.hint}>{t('qrInspectionHint')}</Text>
        </Panel>
      ) : null}
    </PassengerScreen>
  );
}

function Info({ label, value }) {
  return <View style={styles.info}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{String(value)}</Text></View>;
}

const styles = StyleSheet.create({
  ticket: { alignItems: 'center', paddingVertical: 24, gap: 8, backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  icon: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: 'rgba(255,255,255,.12)' },
  status: { color: '#A8E5C5', fontSize: 10, fontWeight: '900', letterSpacing: 1.2, marginTop: 5 },
  route: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', textAlign: 'center' },
  to: { color: '#F6C36D', fontSize: 11, fontWeight: '800' },
  number: { color: 'rgba(255,255,255,.68)', fontSize: 11, marginTop: 8 },
  details: { gap: 14 },
  info: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  label: { color: colors.textMuted, fontSize: 11 },
  value: { color: colors.textPrimary, fontSize: 11, fontWeight: '700', textAlign: 'right' },
  qrPanel: { alignItems: 'center', gap: 10 },
  qrCodeWrap: { padding: 14, borderRadius: 16, backgroundColor: '#FFFFFF' },
  qrTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: '800' },
  qrCode: { color: colors.primaryLight, fontSize: 10, textAlign: 'center', lineHeight: 16 },
  hint: { color: colors.textMuted, fontSize: 10, textAlign: 'center' },
});
