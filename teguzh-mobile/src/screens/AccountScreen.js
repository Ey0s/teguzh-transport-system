import React, { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ChevronRight, CircleUserRound, KeyRound, LifeBuoy, Phone, ShieldCheck } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { colors } from '../theme/colors';
import { EmptyState, Field, LoadingState, Notice, PageHeader, Panel, PassengerScreen, PrimaryButton } from '../components/PassengerUI';

export default function AccountScreen({ navigation }) {
  const { user, getMe, changePassword, sendPhoneVerification, verifyPhone, logout } = useAuth();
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
      setError(requestError.message || 'Could not refresh your profile.');
    } finally {
      setLoading(false);
    }
  }, [getMe, isSignedIn]);

  useFocusEffect(useCallback(() => { loadProfile(); }, [loadProfile]));

  const submitPassword = async () => {
    setWorking('password');
    setError('');
    setNotice('');
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setNotice('Your password has been updated.');
    } catch (requestError) {
      setError(requestError.message || 'Could not update your password.');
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
      setNotice('A verification code has been sent to your phone.');
    } catch (requestError) {
      setError(requestError.message || 'Could not send a verification code.');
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
      setNotice('Your phone number has been verified.');
      await loadProfile();
    } catch (requestError) {
      setError(requestError.message || 'Could not verify your phone number.');
    } finally {
      setWorking('');
    }
  };

  const signOut = () => {
    Alert.alert('Sign out?', 'You can sign in again to manage your trips.', [
      { text: 'Stay signed in', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: logout },
    ]);
  };

  return (
    <PassengerScreen>
      <PageHeader title="Account" subtitle="Your profile and travel preferences." />
      {error ? <Notice message={error} error /> : null}
      {notice ? <Notice message={notice} /> : null}
      {!user ? (
        <EmptyState title="Welcome to Teguzh" detail="Sign in or create an account to manage your bookings, tickets and travel updates." action="Sign in or register" onAction={() => navigation.getParent()?.navigate('Login')} />
      ) : (
        <>
          {loading && !profile ? <LoadingState label="Loading your profile…" /> : null}
          <Panel style={styles.profile}>
            <View style={styles.avatar}><CircleUserRound size={25} color={colors.primaryLight} /></View>
            <View style={styles.profileCopy}>
              <Text style={styles.name}>{profile?.full_name || 'Passenger'}</Text>
              <Text style={styles.contact}>{profile?.email || 'Email not provided'}</Text>
              <Text style={styles.contact}>{profile?.phone || 'Phone not provided'}</Text>
            </View>
          </Panel>

          <View style={styles.quickLinks}>
            <QuickLink icon={<LifeBuoy size={17} color={colors.primaryLight} />} title="Help & support" subtitle="Ask for help or check a request" onPress={() => navigation.getParent()?.navigate('Support')} />
            <QuickLink icon={<ShieldCheck size={17} color={colors.primaryLight} />} title="Rate a trip" subtitle="Share feedback on a completed journey" onPress={() => navigation.getParent()?.navigate('Feedback')} />
          </View>

          <Panel style={styles.formPanel}>
            <View style={styles.headingRow}><KeyRound size={17} color={colors.accentLight} /><Text style={styles.sectionTitle}>Change password</Text></View>
            <Field label="Current password" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry placeholder="Enter current password" autoCapitalize="none" />
            <Field label="New password" value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder="At least 8 characters" autoCapitalize="none" />
            <PrimaryButton title="Update password" onPress={submitPassword} loading={working === 'password'} disabled={!currentPassword || newPassword.length < 8} />
          </Panel>

          <Panel style={styles.formPanel}>
            <View style={styles.headingRow}><Phone size={17} color={colors.accentLight} /><Text style={styles.sectionTitle}>Phone verification</Text></View>
            <Text style={styles.help}>Confirm your phone number to help protect your account.</Text>
            <PrimaryButton title="Send verification code" secondary onPress={requestPhoneCode} loading={working === 'phone'} />
            <Field label="6-digit code" value={otp} onChangeText={setOtp} keyboardType="number-pad" placeholder="000000" autoCapitalize="none" />
            <PrimaryButton title="Verify phone" onPress={confirmPhone} loading={working === 'verify'} disabled={!/^\d{6}$/.test(otp)} />
          </Panel>

          <PrimaryButton title="Sign out" secondary onPress={signOut} />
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
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: '800' },
  help: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
});
