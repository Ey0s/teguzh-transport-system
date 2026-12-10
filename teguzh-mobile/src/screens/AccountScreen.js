import React, { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ChevronRight, CircleUserRound, KeyRound, LifeBuoy, Phone, ShieldCheck } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { colors } from '../theme/colors';
import { EmptyState, Field, LoadingState, Notice, PageHeader, Panel, PassengerScreen, PrimaryButton } from '../components/PassengerUI';

export default function AccountScreen({ navigation }) {
  const { user, getMe, changePassword, sendPhoneVerification, verifyPhone, logout } = useAuth();
  const { lang, setLang, t } = useLang();
  const isSignedIn = Boolean(user);
  const [profile, setProfile] = useState(user);
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [otp, setOtp] = useState('');

  const loadProfile = useCallback(async () => {
    if (!isSignedIn) return;
    setLoading(true);
    setError('');
    try {
      setProfile(await getMe());
    } catch (requestError) {
      setError(requestError.message || t('couldNotRefreshProfile'));
    } finally {
      setLoading(false);
    }
  }, [getMe, isSignedIn, t]);

  useFocusEffect(useCallback(() => { loadProfile(); }, [loadProfile]));

  const submitPassword = async () => {
    setWorking('password');
    setError('');
    setNotice('');
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setNotice(t('passwordUpdated'));
    } catch (requestError) {
      setError(requestError.message || t('couldNotUpdatePassword'));
    } finally {
      setWorking('');
    }
  };

  const requestPhoneCode = async () => {
    setWorking('phone');
    setError('');
    setNotice('');
    try {
      await sendPhoneVerification();
      setNotice(t('verificationCodeSent'));
    } catch (requestError) {
      setError(requestError.message || t('couldNotSendCode'));
    } finally {
      setWorking('');
    }
  };

  const confirmPhone = async () => {
    setWorking('verify');
    setError('');
    setNotice('');
    try {
      await verifyPhone(otp);
      setOtp('');
      setNotice(t('phoneVerified'));
      await loadProfile();
    } catch (requestError) {
      setError(requestError.message || t('couldNotVerifyPhone'));
    } finally {
      setWorking('');
    }
  };

  const signOut = () => {
    Alert.alert(t('signOutTitle'), t('signOutMessage'), [
      { text: t('close'), style: 'cancel' },
      { text: t('signOut'), style: 'destructive', onPress: logout },
    ]);
  };

  return (
    <PassengerScreen>
      <PageHeader title={t('accountTitle')} subtitle={t('accountSubtitle')} />
      <Panel style={styles.languagePanel}>
        <Text style={styles.sectionTitle}>{t('languageName')}</Text>
        <View style={styles.languageChoices}>
          {[
            ['en', t('english')],
            ['am', t('amharic')],
            ['om', t('oromo')],
          ].map(([code, label]) => (
            <TouchableOpacity
              key={code}
              style={[styles.languageChoice, lang === code && styles.languageChoiceActive]}
              onPress={() => setLang(code)}
              accessibilityRole="button"
              accessibilityState={{ selected: lang === code }}
            >
              <Text style={[styles.languageChoiceText, lang === code && styles.languageChoiceTextActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </Panel>
      {error ? <Notice message={error} error /> : null}
      {notice ? <Notice message={notice} /> : null}
      {!user ? (
        <EmptyState title={t('welcomeToTeguzh')} detail={t('accountGuestMessage')} action={t('signInOrRegister')} onAction={() => navigation.getParent()?.navigate('Login')} />
      ) : (
        <>
          {loading && !profile ? <LoadingState label={t('loadingProfile')} /> : null}
          <Panel style={styles.profile}>
            <View style={styles.avatar}><CircleUserRound size={25} color={colors.primaryLight} /></View>
            <View style={styles.profileCopy}>
              <Text style={styles.name}>{profile?.full_name || t('passenger')}</Text>
              <Text style={styles.contact}>{profile?.email || t('emailNotProvided')}</Text>
              <Text style={styles.contact}>{profile?.phone || t('phoneNotProvided')}</Text>
            </View>
          </Panel>

          <View style={styles.quickLinks}>
            <QuickLink icon={<LifeBuoy size={17} color={colors.primaryLight} />} title={t('helpSupport')} subtitle={t('helpSupportSubtitle')} onPress={() => navigation.getParent()?.navigate('Support')} />
            <QuickLink icon={<ShieldCheck size={17} color={colors.primaryLight} />} title={t('rateTrip')} subtitle={t('rateTripSubtitle')} onPress={() => navigation.getParent()?.navigate('Feedback')} />
          </View>

          <Panel style={styles.formPanel}>
            <View style={styles.headingRow}><KeyRound size={17} color={colors.accentLight} /><Text style={styles.sectionTitle}>{t('changePassword')}</Text></View>
            <Field label={t('currentPassword')} value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry placeholder={t('enterCurrentPassword')} autoCapitalize="none" />
            <Field label={t('newPassword')} value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder={t('passwordLength')} autoCapitalize="none" />
            <PrimaryButton title={t('updatePassword')} onPress={submitPassword} loading={working === 'password'} disabled={!currentPassword || newPassword.length < 8} />
          </Panel>

          <Panel style={styles.formPanel}>
            <View style={styles.headingRow}><Phone size={17} color={colors.accentLight} /><Text style={styles.sectionTitle}>{t('phoneVerification')}</Text></View>
            <Text style={styles.help}>{t('phoneVerificationHelp')}</Text>
            <PrimaryButton title={t('sendVerificationCode')} secondary onPress={requestPhoneCode} loading={working === 'phone'} />
            <Field label={t('sixDigitCode')} value={otp} onChangeText={setOtp} keyboardType="number-pad" placeholder="000000" autoCapitalize="none" />
            <PrimaryButton title={t('verifyPhone')} onPress={confirmPhone} loading={working === 'verify'} disabled={!/^\d{6}$/.test(otp)} />
          </Panel>

          <PrimaryButton title={t('signOut')} secondary onPress={signOut} />
        </>
      )}
    </PassengerScreen>
  );
}

function QuickLink({ icon, title, subtitle, onPress }) {
  return (
    <TouchableOpacity style={styles.quickLink} onPress={onPress} accessibilityRole="button">
      <View style={styles.quickIcon}>{icon}</View>
      <View style={styles.quickCopy}><Text style={styles.quickTitle}>{title}</Text><Text style={styles.quickSub}>{subtitle}</Text></View>
      <ChevronRight size={17} color={colors.textMuted} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 20 },
  avatar: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: 'rgba(20,184,166,.13)' },
  profileCopy: { flex: 1, gap: 4 },
  name: { color: colors.textPrimary, fontSize: 16, fontWeight: '900' },
  contact: { color: colors.textMuted, fontSize: 11 },
  quickLinks: { gap: 9 },
  quickLink: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 13, paddingHorizontal: 13, borderRadius: 18, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border },
  quickIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: 'rgba(20,184,166,.1)' },
  quickCopy: { flex: 1 },
  quickTitle: { color: colors.textPrimary, fontSize: 12, fontWeight: '800' },
  quickSub: { color: colors.textMuted, fontSize: 10, marginTop: 3 },
  formPanel: { gap: 13 },
  languagePanel: { gap: 11 },
  languageChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  languageChoice: { flexGrow: 1, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 11, backgroundColor: colors.bgCardHover, borderWidth: 1, borderColor: colors.border },
  languageChoiceActive: { backgroundColor: colors.primaryDark, borderColor: colors.primaryLight },
  languageChoiceText: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
  languageChoiceTextActive: { color: colors.textInverse },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: '800' },
  help: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
});
