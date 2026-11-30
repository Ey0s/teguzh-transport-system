import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Star } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { createFeedback } from '../services/passenger';
import { colors } from '../theme/colors';
import { EmptyState, Field, Notice, PageHeader, Panel, PassengerScreen, PrimaryButton } from '../components/PassengerUI';

export default function FeedbackScreen({ navigation, route }) {
  const { user } = useAuth();
  const tripId = route.params?.tripId;
  const [rating, setRating] = useState(5);
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const submit = useCallback(async () => {
    if (!tripId) {
      setError('Open feedback from a completed trip so we can attach your review.');
      return;
    }
    setWorking(true);
    setError('');
    setNotice('');
    try {
      await createFeedback({ tripId, rating, message: message.trim() });
      setNotice('Thank you. Your trip feedback has been submitted.');
      setMessage('');
    } catch (requestError) {
      setError(requestError.message || 'Could not submit feedback.');
    } finally {
      setWorking(false);
    }
  }, [message, rating, tripId]);

  return (
    <PassengerScreen>
      <PageHeader title="Rate your trip" subtitle="Your feedback helps improve every journey." onBack={() => navigation.goBack()} />
      {error ? <Notice message={error} error /> : null}
      {notice ? <Notice message={notice} /> : null}
      {!user ? (
        <EmptyState title="Sign in to leave feedback" detail="Trip reviews are connected to your passenger account." action="Sign in" onAction={() => navigation.navigate('Login')} />
      ) : !tripId ? (
        <EmptyState title="Choose a completed trip" detail="Open one of your completed bookings and tap “Rate this trip” to send feedback." action="My trips" onAction={() => navigation.navigate('MainTabs', { screen: 'Bookings' })} />
      ) : (
        <Panel style={styles.panel}>
          <Text style={styles.heading}>How was your journey?</Text>
          <Text style={styles.detail}>Trip reference · {tripId.slice(0, 8).toUpperCase()}</Text>
          <View style={styles.rating} accessibilityRole="radiogroup">
            {[1, 2, 3, 4, 5].map((value) => (
              <TouchableOpacity key={value} onPress={() => setRating(value)} accessibilityRole="radio" accessibilityState={{ selected: rating === value }} accessibilityLabel={`${value} star${value === 1 ? '' : 's'}`}>
                <Star size={30} color={value <= rating ? colors.accentLight : colors.textMuted} fill={value <= rating ? colors.accentLight : 'transparent'} />
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.ratingCaption}>{rating} out of 5</Text>
          <Field label="Share more (optional)" value={message} onChangeText={setMessage} placeholder="Tell us about the ride, staff, or comfort…" multiline />
          <PrimaryButton title="Submit feedback" onPress={submit} loading={working} />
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
