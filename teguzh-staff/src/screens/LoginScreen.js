import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, Alert, KeyboardAvoidingView,
  Platform, ScrollView, ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { colors } from '../theme/colors';

export default function LoginScreen() {
  const { login } = useAuth();
  const { t, toggleLang, lang } = useLang();
  const insets = useSafeAreaInsets();

  const [phone, setPhone]             = useState('');
  const [password, setPassword]       = useState('');
  const [loading, setLoading]         = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleLogin = async () => {
    const trimmedPhone = phone.trim();
    const trimmedPass  = password.trim();

    if (!trimmedPhone || !trimmedPass) {
      Alert.alert(t('loginError'), t('fillAllFields'));
      return;
    }

    setLoading(true);
    try {
      await login(trimmedPhone, trimmedPass);
      // Navigation happens automatically — RootNavigator reacts to user state.
    } catch (error) {
      Alert.alert(t('loginError'), error.message || 'An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <LinearGradient
        colors={['#070D18', '#0D1A2D', '#070D18']}
        style={[styles.flex, { paddingTop: insets.top, paddingBottom: insets.bottom + 16 }]}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Language toggle */}
          <TouchableOpacity style={styles.langBtn} onPress={toggleLang}>
            <Ionicons name="language-outline" size={16} color={colors.primary} />
            <Text style={styles.langLabel}>{t('switchLanguage')}</Text>
          </TouchableOpacity>

          {/* Brand mark */}
          <View style={styles.brand}>
            <View style={styles.logoRing}>
              <View style={styles.logoInner}>
                <Ionicons name="bus" size={34} color={colors.primary} />
              </View>
            </View>
            <Text style={styles.appName}>{t('appName')}</Text>
            <Text style={styles.appSubtitle}>{t('appSubtitle')}</Text>
          </View>

          {/* Card */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('signIn')}</Text>

            {/* Phone */}
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>{t('phone')}</Text>
              <View style={styles.inputWrap}>
                <Ionicons name="call-outline" size={18} color={colors.textMuted} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder={t('phonePlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                  autoCapitalize="none"
                  returnKeyType="next"
                />
              </View>
            </View>

            {/* Password */}
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>{t('password')}</Text>
              <View style={styles.inputWrap}>
                <Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} style={styles.inputIcon} />
                <TextInput
                  style={[styles.input, styles.inputPassword]}
                  placeholder={t('passwordPlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  returnKeyType="done"
                  onSubmitEditing={handleLogin}
                />
                <TouchableOpacity
                  style={styles.eyeBtn}
                  onPress={() => setShowPassword((v) => !v)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color={colors.textMuted}
                  />
                </TouchableOpacity>
              </View>
            </View>

            {/* Submit */}
            <TouchableOpacity
              style={[styles.submitBtn, loading && styles.submitBtnDisabled]}
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.82}
            >
              {loading ? (
                <View style={styles.submitInner}>
                  <ActivityIndicator color="#fff" size="small" />
                  <Text style={styles.submitLabel}>{t('signingIn')}</Text>
                </View>
              ) : (
                <Text style={styles.submitLabel}>{t('signIn')}</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Role hint */}
          <View style={styles.hint}>
            <Ionicons name="information-circle-outline" size={15} color={colors.textMuted} />
            <Text style={styles.hintText}>
              {lang === 'en'
                ? 'For Drivers and Inspectors only'
                : 'ለሹፌሮች እና ኢንስፔክተሮች ብቻ'}
            </Text>
          </View>
        </ScrollView>
      </LinearGradient>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 32,
  },

  langBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-end',
    backgroundColor: colors.bgCard,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
  },
  langLabel: { color: colors.primary, fontSize: 12, fontWeight: '600' },

  brand: { alignItems: 'center', paddingVertical: 32 },
  logoRing: {
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 1.5,
    borderColor: colors.primaryGlow,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  logoInner: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(13,148,136,0.12)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  appName: {
    fontSize: 30,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: -0.5,
  },
  appSubtitle: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 4,
    letterSpacing: 0.3,
  },

  card: {
    backgroundColor: colors.bgCard,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.borderLight,
    padding: 24,
    gap: 20,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 4,
  },

  field: { gap: 8 },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },

  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgInput,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
  },
  inputIcon: { marginRight: 8 },
  input: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 15,
    paddingVertical: Platform.OS === 'ios' ? 14 : 11,
  },
  inputPassword: { paddingRight: 8 },
  eyeBtn: { padding: 4 },

  submitBtn: {
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 4,
  },
  submitBtnDisabled: { opacity: 0.6 },
  submitInner: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  submitLabel: { color: '#fff', fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },

  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: 24,
  },
  hintText: { color: colors.textMuted, fontSize: 12 },
});
