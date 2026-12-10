import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Star } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { createFeedback } from '../services/passenger';
import { colors } from '../theme/colors';
import { EmptyState, Field, Notice, PageHeader, Panel, PassengerScreen, PrimaryButton } from '../components/PassengerUI';

export default function FeedbackScreen({ navigation, route }) {
  const { user } = useAuth();
  const { t } = useLang();
  const tripId = route.params?.tripId;
  const [rating, setRating] = useState(5);
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const submit = useCallback(async () => {
    if (!tripId) {
      setError(t('feedbackNeedsTrip'));
      return;
    }
    setWorking(true);
    setError('');
    setNotice('');
    try {
      await createFeedback({ tripId, rating, message: message.trim() });
      setNotice(t('feedbackSubmitted'));
      setMessage('');
    } catch (requestError) {
      setError(requestError.message || t('couldNotSubmitFeedback'));
    } finally {
      setWorking(false);
    }
  }, [message, rating, t, tripId]);

  return (
    <PassengerScreen>
      <PageHeader title={t('rateYourTrip')} subtitle={t('feedbackSubtitle')} onBack={() => navigation.goBack()} />
      {error ? <Notice message={error} error /> : null}
      {notice ? <Notice message={notice} /> : null}
      {!user ? (
        <EmptyState title={t('signInToFeedback')} detail={t('feedbackSignInHelp')} action={t('login')} onAction={() => navigation.navigate('Login')} />
      ) : !tripId ? (
        <EmptyState title={t('chooseCompletedTrip')} detail={t('chooseTripForFeedback')} action={t('myTrips')} onAction={() => navigation.navigate('MainTabs', { screen: 'Bookings' })} />
      ) : (
        <Panel style={styles.panel}>
          <Text style={styles.heading}>{t('howWasJourney')}</Text>
          <Text style={styles.detail}>{t('tripReference')} · {tripId.slice(0, 8).toUpperCase()}</Text>
          <View style={styles.rating} accessibilityRole="radiogroup">
            {[1, 2, 3, 4, 5].map((value) => (
              <TouchableOpacity key={value} onPress={() => setRating(value)} accessibilityRole="radio" accessibilityState={{ selected: rating === value }} accessibilityLabel={`${value} star${value === 1 ? '' : 's'}`}>
                <Star size={30} color={value <= rating ? colors.accentLight : colors.textMuted} fill={value <= rating ? colors.accentLight : 'transparent'} />
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.ratingCaption}>{rating} {t('outOfFive')}</Text>
          <Field label={t('shareMore')} value={message} onChangeText={setMessage} placeholder={t('feedbackPlaceholder')} multiline />
          <PrimaryButton title={t('submitFeedback')} onPress={submit} loading={working} />
        </Panel>
      )}
    </PassengerScreen>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 14 },
  heading: { color: colors.textPrimary, fontSize: 18, fontWeight: '900' },
  detail: { color: colors.textMuted, fontSize: 11 },
  rating: { flexDirection: 'row', justifyContent: 'center', gap: 12, paddingVertical: 6 },
  ratingCaption: { color: colors.accentLight, fontSize: 12, fontWeight: '800', textAlign: 'center', marginTop: -7 },
});
