import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ArrowRight, BusFront, TicketCheck } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { getMyTickets } from '../services/passenger';
import { colors } from '../theme/colors';
import { EmptyState, LoadingState, Notice, PageHeader, PassengerScreen } from '../components/PassengerUI';

export default function TicketsScreen({ navigation }) {
  const { user } = useAuth();
  const { t } = useLang();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadTickets = useCallback(async () => {
    if (!user) {
      setLoading(false);
      setTickets([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setTickets(await getMyTickets());
    } catch (requestError) {
      setError(requestError.message || t('couldNotLoadTickets'));
    } finally {
      setLoading(false);
    }
  }, [t, user]);

  useFocusEffect(useCallback(() => { loadTickets(); }, [loadTickets]));

  return (
    <PassengerScreen>
      <PageHeader title={t('tickets')} subtitle={t('myTicketsSubtitle')} />
      {error ? <Notice message={error} error /> : null}
      {!user ? (
        <EmptyState title={t('signInToTickets')} detail={t('ticketsSignInHelp')} action={t('login')} onAction={() => navigation.getParent()?.navigate('Login')} />
      ) : loading ? (
        <LoadingState label={t('loadingBoardingPasses')} />
      ) : tickets.length === 0 ? (
        <EmptyState title={t('noTickets')} detail={t('ticketAppearsAfterPayment')} />
      ) : (
        <View style={styles.list}>
          {tickets.map((ticket) => {
            const route = ticket.booking?.trip?.schedule?.route || {};
            const origin = ticket.origin || route.origin || t('departureCity');
            const destination = ticket.destination || route.destination || t('destinationCity');
            return (
              <TouchableOpacity key={ticket.id} style={styles.ticket} onPress={() => navigation.getParent()?.navigate('TicketDetails', { ticketId: ticket.id })} accessibilityRole="button">
                <View style={styles.ticketHeader}>
                  <View style={styles.icon}><TicketCheck size={18} color={colors.primaryLight} /></View>
                  <View style={styles.ticketCopy}>
                    <Text style={styles.ticketNo}>{ticket.ticket_number || `Ticket ${ticket.id?.slice(0, 8)}`}</Text>
                    <Text style={styles.ticketStatus}>{String(ticket.status || 'ACTIVE').toUpperCase()}</Text>
                  </View>
                  <ArrowRight size={17} color={colors.textMuted} />
                </View>
                <View style={styles.route}>
                  <BusFront size={15} color={colors.accentLight} />
                  <Text style={styles.routeText} numberOfLines={1}>{origin} <Text style={styles.arrow}>→</Text> {destination}</Text>
                </View>
                <View style={styles.ticketFoot}>
                  <Text style={styles.small}>{t('seatLabel')} {ticket.seat_numbers?.join(', ') || ticket.seat_number || '—'}</Text>
                  <Text style={styles.small}>{ticket.departure_date || t('boardingPass')}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </PassengerScreen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  ticket: { padding: 15, borderRadius: 17, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, gap: 14 },
  ticketHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: 'rgba(20,184,166,.12)' },
  ticketCopy: { flex: 1 },
  ticketNo: { color: colors.textPrimary, fontSize: 13, fontWeight: '800' },
  ticketStatus: { color: colors.success, fontSize: 9, fontWeight: '900', marginTop: 4 },
  route: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 11, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  routeText: { flex: 1, color: colors.textPrimary, fontSize: 12, fontWeight: '700' },
  arrow: { color: colors.primaryLight },
  ticketFoot: { flexDirection: 'row', justifyContent: 'space-between' },
  small: { color: colors.textMuted, fontSize: 10 },
});
