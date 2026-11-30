import React from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, Alert, StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '../../theme/colors';
import { useLang } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import Header    from '../../components/Header';
import Card      from '../../components/Card';
import InfoRow   from '../../components/InfoRow';
import StatusBadge from '../../components/StatusBadge';

export default function DriverProfileScreen() {
  const { t, toggleLang } = useLang();
  const { user, logout }  = useAuth();

  const handleLogout = () => {
    Alert.alert(
      t('signOut'),
      t('signOutConfirm'),
      [
        { text: t('cancel'), style: 'cancel' },
        { text: t('signOut'), style: 'destructive', onPress: logout },
      ],
    );
  };

  const initials = (user?.full_name ?? 'D')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <View style={styles.container}>
      <Header title={t('profile')} showLangToggle />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* Avatar hero */}
        <LinearGradient colors={['rgba(13,148,136,0.10)', 'transparent']} style={styles.heroWrap}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <Text style={styles.heroName}>{user?.full_name ?? '—'}</Text>
          <View style={styles.roleRow}>
            <Ionicons name="bus-outline" size={14} color={colors.primary} />
            <Text style={styles.roleLabel}>{t('roleDriver')}</Text>
            {user?.status && <StatusBadge status={user.status} size="sm" />}
          </View>
        </LinearGradient>

        {/* Details */}
        <Card style={styles.section}>
          <InfoRow label={t('phone')}          value={user?.phone} />
          <InfoRow label={t('email')}          value={user?.email} />
          <InfoRow label={t('company')}        value={user?.company_name} />
          <InfoRow label={t('licenseNumber')}  value={user?.license_number} />
          <InfoRow label={t('licenseExpiry')}  value={user?.license_expiry ? new Date(user.license_expiry).toLocaleDateString() : '—'} />
          <InfoRow label={t('driverStatus')}   value={user?.driver_status ?? user?.status} last />
        </Card>

        {/* Language toggle */}
        <TouchableOpacity style={styles.langRow} onPress={toggleLang} activeOpacity={0.75}>
          <Ionicons name="language-outline" size={20} color={colors.primary} />
          <Text style={styles.langLabel}>{t('switchLanguage')}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </TouchableOpacity>

        {/* Version */}
        <Text style={styles.version}>{t('version')} 1.0.0</Text>

        {/* Sign out */}
        <TouchableOpacity style={styles.signOutBtn} onPress={handleLogout} activeOpacity={0.8}>
          <Ionicons name="log-out-outline" size={20} color={colors.danger} />
          <Text style={styles.signOutLabel}>{t('signOut')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgDark },
  scroll:    { padding: 16, paddingBottom: 40, gap: 16 },

  heroWrap: {
    borderRadius: 20,
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatar: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: 'rgba(13,148,136,0.18)',
    borderWidth: 2,
    borderColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  avatarText:  { fontSize: 28, fontWeight: '800', color: colors.primary },
  heroName:    { fontSize: 20, fontWeight: '700', color: colors.textPrimary, marginBottom: 6 },
  roleRow:     { flexDirection: 'row', alignItems: 'center', gap: 6 },
  roleLabel:   { fontSize: 13, color: colors.primary, fontWeight: '600' },

  section:  {},
  langRow:  {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 15,
    paddingHorizontal: 16,
    gap: 12,
  },
  langLabel: { flex: 1, color: colors.textPrimary, fontSize: 15, fontWeight: '500' },

  version: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },

  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(239,68,68,0.10)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.25)',
    paddingVertical: 15,
    gap: 10,
  },
  signOutLabel: { color: colors.danger, fontSize: 15, fontWeight: '700' },
});
