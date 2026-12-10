import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Bell, Check, Circle } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { getNotifications, markNotificationRead } from '../services/passenger';
import { colors } from '../theme/colors';
import { EmptyState, LoadingState, Notice, PageHeader, PassengerScreen, PrimaryButton } from '../components/PassengerUI';

export default function NotificationsScreen({ navigation }) {
  const { user } = useAuth();
  const { t } = useLang();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [workingId, setWorkingId] = useState('');

  const loadNotifications = useCallback(async () => {
    if (!user) {
      setLoading(false);
      setNotifications([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setNotifications(await getNotifications());
    } catch (requestError) {
      setError(requestError.message || t('couldNotLoadNotifications'));
    } finally {
      setLoading(false);
    }
  }, [t, user]);

  useFocusEffect(useCallback(() => { loadNotifications(); }, [loadNotifications]));

  const markRead = async (item) => {
    if (item.is_read || item.read_at) return;
    setWorkingId(item.id);
    setError('');
    try {
      await markNotificationRead(item.id);
      setNotifications((current) => current.map((notification) => notification.id === item.id ? { ...notification, is_read: true, read_at: new Date().toISOString() } : notification));
    } catch (requestError) {
      setError(requestError.message || t('couldNotMarkRead'));
    } finally {
      setWorkingId('');
    }
  };

  return (
    <PassengerScreen>
      <PageHeader title={t('updates')} subtitle={t('updatesSubtitle')} right={user ? <Bell size={20} color={colors.primaryLight} /> : null} />
      {error ? <Notice message={error} error /> : null}
      {!user ? (
        <EmptyState title={t('signInToUpdates')} detail={t('updatesSignInHelp')} action={t('login')} onAction={() => navigation.getParent()?.navigate('Login')} />
      ) : loading ? (
        <LoadingState label={t('checkingUpdates')} />
      ) : notifications.length === 0 ? (
        <EmptyState title={t('allCaughtUp')} detail={t('newUpdatesAppear')} />
      ) : (
        <View style={styles.list}>
          {notifications.map((item) => {
            const read = Boolean(item.is_read || item.read_at);
            return (
              <TouchableOpacity key={item.id} style={[styles.item, !read && styles.unreadItem]} onPress={() => markRead(item)} disabled={workingId === item.id} accessibilityRole="button">
                <View style={[styles.typeIcon, !read && styles.activeIcon]}>{read ? <Check size={15} color={colors.textMuted} /> : <Circle size={10} fill={colors.primaryLight} color={colors.primaryLight} />}</View>
                <View style={styles.copy}>
                  <View style={styles.titleRow}><Text style={styles.title}>{item.title || item.type || t('teguazUpdate')}</Text>{!read ? <Text style={styles.new}>{t('new')}</Text> : null}</View>
                  <Text style={styles.message}>{item.message || item.body || t('newUpdateMessage')}</Text>
                  <Text style={styles.date}>{item.created_at ? new Date(item.created_at).toLocaleString() : ''}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
      {user ? <PrimaryButton title={t('refresh')} onPress={loadNotifications} secondary loading={loading} /> : null}
    </PassengerScreen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  item: { flexDirection: 'row', gap: 11, padding: 14, borderRadius: 15, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border },
  unreadItem: { borderColor: 'rgba(22,129,102,.24)', backgroundColor: '#F4F9F5' },
  typeIcon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.bgCardHover },
  activeIcon: { backgroundColor: 'rgba(20,184,166,.14)' },
  copy: { flex: 1, gap: 5 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  title: { flex: 1, color: colors.textPrimary, fontSize: 12, fontWeight: '800' },
  new: { color: colors.primaryLight, fontSize: 8, fontWeight: '900' },
  message: { color: colors.textSecondary, fontSize: 11, lineHeight: 17 },
  date: { color: colors.textMuted, fontSize: 9, marginTop: 2 },
});
