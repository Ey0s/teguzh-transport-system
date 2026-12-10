import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { LifeBuoy } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { createSupportRequest, getMySupportRequests } from '../services/passenger';
import { colors } from '../theme/colors';
import { EmptyState, Field, LoadingState, Notice, PageHeader, Panel, PassengerScreen, PrimaryButton } from '../components/PassengerUI';

export default function SupportScreen({ navigation }) {
  const { user } = useAuth();
  const { t } = useLang();
  const [requests, setRequests] = useState([]);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadRequests = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setRequests(await getMySupportRequests());
    } catch (requestError) {
      setError(requestError.message || t('couldNotLoadSupport'));
    } finally {
      setLoading(false);
    }
  }, [t, user]);

  useFocusEffect(useCallback(() => { loadRequests(); }, [loadRequests]));

  const submit = async () => {
    setWorking(true);
    setError('');
    setNotice('');
    try {
      const request = await createSupportRequest({ subject: subject.trim(), description: description.trim() });
      setRequests((current) => [request, ...current]);
      setSubject('');
      setDescription('');
      setNotice(t('supportRequestSent'));
    } catch (requestError) {
      setError(requestError.message || t('couldNotSendSupport'));
    } finally {
      setWorking(false);
    }
  };

  return (
    <PassengerScreen>
      <PageHeader title={t('helpSupport')} subtitle={t('helpSupportSubtitleFull')} onBack={() => navigation.goBack()} />
      {error ? <Notice message={error} error /> : null}
      {notice ? <Notice message={notice} /> : null}
      {!user ? (
        <EmptyState title={t('signInToSupport')} detail={t('supportSignInHelp')} action={t('login')} onAction={() => navigation.navigate('Login')} />
      ) : (
        <>
          <Panel style={styles.form}>
            <View style={styles.heading}><LifeBuoy size={17} color={colors.primaryLight} /><Text style={styles.headingText}>{t('newSupportRequest')}</Text></View>
            <Field label={t('subject')} value={subject} onChangeText={setSubject} placeholder={t('subjectPlaceholder')} />
            <Field label={t('details')} value={description} onChangeText={setDescription} placeholder={t('detailsPlaceholder')} multiline />
            <PrimaryButton title={t('sendRequest')} onPress={submit} loading={working} disabled={subject.trim().length < 3 || description.trim().length < 5} />
          </Panel>
          <Text style={styles.listTitle}>{t('yourRequests')}</Text>
          {loading ? <LoadingState label={t('loadingSupportHistory')} /> : requests.length === 0 ? (
            <EmptyState title={t('noRequests')} detail={t('supportHistoryEmpty')} />
          ) : requests.map((item) => (
            <Panel key={item.id} style={styles.request}>
              <View style={styles.requestTop}><Text style={styles.subject}>{item.subject}</Text><Text style={styles.status}>{String(item.status || 'OPEN').replace(/_/g, ' ')}</Text></View>
              <Text style={styles.description}>{item.description}</Text>
              <Text style={styles.date}>{item.created_at ? new Date(item.created_at).toLocaleDateString() : ''}</Text>
            </Panel>
          ))}
        </>
      )}
    </PassengerScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 13 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headingText: { color: colors.textPrimary, fontSize: 14, fontWeight: '800' },
  listTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: '800', marginTop: 5 },
  request: { gap: 8 },
  requestTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  subject: { flex: 1, color: colors.textPrimary, fontSize: 12, fontWeight: '800' },
  status: { color: colors.primaryLight, fontSize: 9, fontWeight: '900' },
  description: { color: colors.textSecondary, fontSize: 11, lineHeight: 17 },
  date: { color: colors.textMuted, fontSize: 9 },
});
