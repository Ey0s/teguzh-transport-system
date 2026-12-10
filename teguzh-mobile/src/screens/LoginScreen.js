import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import {
  ArrowLeft,
  ArrowRight,
  BusFront,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  Phone,
  UserRound,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { colors } from '../theme/colors';

export default function LoginScreen({ onBack }) {
  const [authMode, setAuthMode] = useState('login');
  const [identifierType, setIdentifierType] = useState('phone');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [registrationToken, setRegistrationToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [noticeMessage, setNoticeMessage] = useState('');
  const { user, login, register, verifyRegistration, resendRegistrationCode } = useAuth();
  const { t } = useLang();

  useEffect(() => {
    if (user) onBack();
  }, [user, onBack]);

  const handleLogin = async () => {
    const identifier = identifierType === 'email' ? email.trim() : phone.trim();
    if (!identifier || !password) {
      setErrorMessage(t('loginRequired'));
      return;
    }

    setLoading(true);
    setErrorMessage('');
    setNoticeMessage('');
    try {
      await login(identifierType, identifier, password);
    } catch (error) {
      setErrorMessage(error.message || t('loginFailed'));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async () => {
    if (!fullName.trim() || !email.trim() || !phone.trim() || password.length < 8) {
      setErrorMessage(t('registerRequired'));
      return;
    }

    setLoading(true);
    setErrorMessage('');
    setNoticeMessage('');
    try {
      const registration = await register({
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
      });
      if (!registration?.registration_token) {
        throw new Error(t('registerFailed'));
      }
      setRegistrationToken(registration.registration_token);
      setNoticeMessage(t(
        registration.sms_delivery_status === 'unconfirmed'
          ? 'registerCodeUnconfirmed'
          : 'registerCodeSent',
      ));
    } catch (error) {
      setErrorMessage(error.message || t('registerFailed'));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyRegistration = async () => {
    if (!/^\d{6}$/.test(otp)) {
      setErrorMessage(t('verificationRequired'));
      return;
    }

    setLoading(true);
    setErrorMessage('');
    setNoticeMessage('');
    try {
      await verifyRegistration(registrationToken, otp);
    } catch (error) {
      setErrorMessage(error.message || t('registerFailed'));
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    setLoading(true);
    setErrorMessage('');
    setNoticeMessage('');
    try {
      const result = await resendRegistrationCode(registrationToken);
      setNoticeMessage(t(
        result?.sms_delivery_status === 'unconfirmed'
          ? 'registerCodeUnconfirmed'
          : 'registerCodeSent',
      ));
    } catch (error) {
      setErrorMessage(error.message || t('registerFailed'));
    } finally {
      setLoading(false);
    }
  };

  const isRegistering = authMode === 'register';
  const isVerifyingRegistration = isRegistering && Boolean(registrationToken);
  const submitAction = isVerifyingRegistration
    ? handleVerifyRegistration
    : isRegistering
      ? handleRegister
      : handleLogin;
  const submitLabel = isVerifyingRegistration
    ? t('verifySubmit')
    : isRegistering
      ? t('registerSubmit')
      : t('loginSubmit');
  const identifierIcon = identifierType === 'email'
    ? <Mail size={17} color={colors.textMuted} />
    : <Phone size={17} color={colors.textMuted} />;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TouchableOpacity
            style={styles.backButton}
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel={t('loginBack')}
          >
            <ArrowLeft size={19} color={colors.textPrimary} />
          </TouchableOpacity>

          <View style={styles.brandMark}>
            <BusFront size={25} color={colors.textInverse} />
          </View>
          <Text style={styles.brandName}>Teguzh <Text style={styles.brandAmharic}>ተጓዥ</Text></Text>
          <Text style={styles.eyebrow}>{t('loginEyebrow')}</Text>

          <View style={styles.heading}>
            <Text style={styles.title}>{isRegistering ? t('registerTitle') : t('loginTitle')}</Text>
            <Text style={styles.subtitle}>{isRegistering ? t('registerSubtitle') : t('loginSubtitle')}</Text>
          </View>

          <View style={styles.formCard}>
            {noticeMessage ? (
              <View style={styles.noticeBox}>
                <Text style={styles.noticeText}>{noticeMessage}</Text>
              </View>
            ) : null}
            {errorMessage ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            ) : null}

            {isRegistering && !isVerifyingRegistration ? (
              <>
                <Text style={styles.label}>{t('registerName')}</Text>
                <View style={styles.inputWrap}>
                  <UserRound size={17} color={colors.textMuted} />
                  <TextInput
                    style={styles.input}
                    placeholder={t('registerNamePlaceholder')}
                    placeholderTextColor={colors.textMuted}
                    value={fullName}
                    onChangeText={setFullName}
                    autoComplete="name"
                    textContentType="name"
                    returnKeyType="next"
                    accessibilityLabel={t('registerName')}
                  />
                </View>

                <Text style={[styles.label, styles.passwordLabel]}>{t('registerEmail')}</Text>
                <View style={styles.inputWrap}>
                  <Mail size={17} color={colors.textMuted} />
                  <TextInput
                    style={styles.input}
                    placeholder={t('registerEmailPlaceholder')}
                    placeholderTextColor={colors.textMuted}
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoComplete="email"
                    textContentType="emailAddress"
                    returnKeyType="next"
                    accessibilityLabel={t('registerEmail')}
                  />
                </View>

                <Text style={[styles.label, styles.passwordLabel]}>{t('loginPhone')}</Text>
                <View style={styles.inputWrap}>
                  <Phone size={17} color={colors.textMuted} />
                  <TextInput
                    style={styles.input}
                    placeholder={t('loginPhonePlaceholder')}
                    placeholderTextColor={colors.textMuted}
                    value={phone}
                    onChangeText={setPhone}
                    keyboardType="phone-pad"
                    autoComplete="tel"
                    textContentType="telephoneNumber"
                    returnKeyType="next"
                    accessibilityLabel={t('loginPhone')}
                  />
                </View>
              </>
            ) : null}

            {isVerifyingRegistration ? (
              <>
                <Text style={styles.label}>{t('verificationCode')}</Text>
                <View style={styles.inputWrap}>
                  <LockKeyhole size={17} color={colors.textMuted} />
                  <TextInput
                    style={styles.input}
                    placeholder={t('verificationCodePlaceholder')}
                    placeholderTextColor={colors.textMuted}
                    value={otp}
                    onChangeText={setOtp}
                    keyboardType="number-pad"
                    maxLength={6}
                    returnKeyType="go"
                    onSubmitEditing={handleVerifyRegistration}
                    accessibilityLabel={t('verificationCode')}
                  />
                </View>
                <TouchableOpacity
                  style={styles.resendButton}
                  onPress={handleResendCode}
                  disabled={loading}
                  accessibilityRole="button"
                >
                  <Text style={styles.linkText}>{t('resendCode')}</Text>
                </TouchableOpacity>
              </>
            ) : null}

            {!isRegistering ? (
              <>
                <Text style={styles.label}>{t('loginWith')}</Text>
                <View style={styles.pickerWrap}>
                  <Picker
                    selectedValue={identifierType}
                    onValueChange={setIdentifierType}
                    style={styles.picker}
                    accessibilityLabel={t('loginWith')}
                  >
                    <Picker.Item label={t('loginPhone')} value="phone" />
                    <Picker.Item label={t('registerEmail')} value="email" />
                  </Picker>
                </View>
                <Text style={[styles.label, styles.passwordLabel]}>
                  {identifierType === 'email' ? t('registerEmail') : t('loginPhone')}
                </Text>
                <View style={styles.inputWrap}>
                  {identifierIcon}
                  <TextInput
                    style={styles.input}
                    placeholder={identifierType === 'email' ? t('registerEmailPlaceholder') : t('loginPhonePlaceholder')}
                    placeholderTextColor={colors.textMuted}
                    value={identifierType === 'email' ? email : phone}
                    onChangeText={identifierType === 'email' ? setEmail : setPhone}
                    keyboardType={identifierType === 'email' ? 'email-address' : 'phone-pad'}
                    autoCapitalize="none"
                    autoComplete={identifierType === 'email' ? 'email' : 'tel'}
                    textContentType={identifierType === 'email' ? 'emailAddress' : 'telephoneNumber'}
                    returnKeyType="next"
                    accessibilityLabel={identifierType === 'email' ? t('registerEmail') : t('loginPhone')}
                  />
                </View>
              </>
            ) : null}

            {!isVerifyingRegistration ? (
              <>
                <Text style={[styles.label, styles.passwordLabel]}>{t('loginPassword')}</Text>
                <View style={styles.inputWrap}>
                  <LockKeyhole size={17} color={colors.textMuted} />
                  <TextInput
                    style={styles.input}
                    placeholder={t('loginPasswordPlaceholder')}
                    placeholderTextColor={colors.textMuted}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    autoComplete={isRegistering ? 'new-password' : 'current-password'}
                    textContentType={isRegistering ? 'newPassword' : 'password'}
                    returnKeyType="go"
                    onSubmitEditing={submitAction}
                    accessibilityLabel={t('loginPassword')}
                  />
                  <TouchableOpacity
                    onPress={() => setShowPassword((visible) => !visible)}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? t('hidePassword') : t('showPassword')}
                  >
                    {showPassword
                      ? <EyeOff size={17} color={colors.textMuted} />
                      : <Eye size={17} color={colors.textMuted} />}
                  </TouchableOpacity>
                </View>
              </>
            ) : null}

            <TouchableOpacity
              style={[styles.submitButton, loading && styles.submitDisabled]}
              onPress={submitAction}
              disabled={loading}
              accessibilityRole="button"
            >
              {loading ? (
                <ActivityIndicator color={colors.textInverse} />
              ) : (
                <>
                  <Text style={styles.submitText}>{submitLabel}</Text>
                  <ArrowRight size={18} color={colors.textInverse} />
                </>
              )}
            </TouchableOpacity>

            {isVerifyingRegistration ? (
              <TouchableOpacity
                style={styles.modeButton}
                onPress={() => {
                  setAuthMode('login');
                  setRegistrationToken('');
                  setOtp('');
                  setErrorMessage('');
                  setNoticeMessage('');
                }}
                disabled={loading}
                accessibilityRole="button"
              >
                <Text style={styles.modeText}>{t('backToLogin')}</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.modeButton}
                onPress={() => {
                  setAuthMode(isRegistering ? 'login' : 'register');
                  setErrorMessage('');
                  setNoticeMessage('');
                  setRegistrationToken('');
                }}
                disabled={loading}
                accessibilityRole="button"
              >
                <Text style={styles.modeText}>
                  {isRegistering ? t('haveAccount') : t('needAccount')}
                  <Text style={styles.linkText}> {isRegistering ? t('loginSubmit') : t('registerSubmit')}</Text>
                </Text>
              </TouchableOpacity>
            )}

            <View style={styles.secureNote}>
              <LockKeyhole size={13} color={colors.primaryLight} />
              <Text style={styles.secureText}>{t('loginSecure')}</Text>
            </View>
          </View>

          <Text style={styles.footerText}>{t('appRoad')}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bgDark,
  },
  keyboard: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 32,
    justifyContent: 'center',
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 30,
  },
  brandMark: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    marginBottom: 14,
  },
  brandName: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
  },
  brandAmharic: {
    color: colors.primaryLight,
    fontWeight: '700',
  },
  eyebrow: {
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginTop: 6,
  },
  heading: {
    marginTop: 30,
    marginBottom: 20,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  subtitle: {
    maxWidth: 290,
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
  },
  formCard: {
    padding: 20,
    borderRadius: 24,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#17372D',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 18,
    elevation: 3,
  },
  errorBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderColor: 'rgba(239, 68, 68, 0.25)',
    borderWidth: 1,
    marginBottom: 16,
  },
  noticeBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderColor: 'rgba(16, 185, 129, 0.25)',
    borderWidth: 1,
    marginBottom: 16,
  },
  noticeText: {
    color: colors.success,
    fontSize: 12,
    lineHeight: 18,
  },
  errorText: {
    color: colors.danger,
    fontSize: 12,
    lineHeight: 18,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },
  passwordLabel: {
    marginTop: 17,
  },
  inputWrap: {
    minHeight: 51,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    borderRadius: 14,
    backgroundColor: colors.bgInput,
    borderWidth: 1,
    borderColor: colors.border,
  },
  input: {
    flex: 1,
    height: 50,
    padding: 0,
    color: colors.textPrimary,
    fontSize: 14,
  },
  pickerWrap: {
    minHeight: 51,
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: colors.bgInput,
    borderWidth: 1,
    borderColor: colors.border,
  },
  picker: {
    color: colors.textPrimary,
  },
  resendButton: {
    alignSelf: 'flex-end',
    marginTop: 12,
  },
  modeButton: {
    alignItems: 'center',
    marginTop: 18,
  },
  modeText: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  linkText: {
    color: colors.primaryLight,
    fontWeight: '700',
  },
  submitButton: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: colors.primary,
    marginTop: 22,
  },
  submitDisabled: {
    opacity: 0.7,
  },
  submitText: {
    color: colors.textInverse,
    fontSize: 14,
    fontWeight: '800',
  },
  secureNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 17,
  },
  secureText: {
    color: colors.textMuted,
    fontSize: 10,
  },
  footerText: {
    color: colors.textMuted,
    fontSize: 11,
    textAlign: 'center',
    marginTop: 28,
  },
});
