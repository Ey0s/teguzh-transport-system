import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bus, User, Mail, Phone, Lock, ArrowRight, AlertCircle, CheckCircle2, KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useLang } from '../context/LanguageContext.jsx';
import { authApi } from '../api/auth.js';
import styles from './Signup.module.css';

export default function Signup() {
  const { signup, fetchUser } = useAuth();
  const { t } = useLang();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [success, setSuccess] = useState(false);

  // OTP step
  const [registrationToken, setRegistrationToken] = useState(null);
  const [otp, setOtp] = useState('');
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resendingOtp, setResendingOtp] = useState(false);
  const [resendAvailableAt, setResendAvailableAt] = useState(null);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [smsDeliveryStatus, setSmsDeliveryStatus] = useState('sent');

  useEffect(() => {
    if (!resendAvailableAt) return undefined;
    const updateCountdown = () => {
      setResendSeconds(Math.max(0, Math.ceil((new Date(resendAvailableAt).getTime() - Date.now()) / 1000)));
    };
    updateCountdown();
    const intervalId = setInterval(updateCountdown, 1000);
    return () => clearInterval(intervalId);
  }, [resendAvailableAt]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (password !== confirmPassword) {
      setErrorMsg(t('passwordsDoNotMatch'));
      return;
    }
    if (password.length < 8) {
      setErrorMsg(t('passwordMinLength'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await signup({
        full_name: fullName,
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        password,
      });

      if (res.success) {
        if (res.data?.registration_token) {
          // Requires OTP verification
          setRegistrationToken(res.data.registration_token);
          setResendAvailableAt(res.data.resend_available_at);
          setSmsDeliveryStatus(res.data.sms_delivery_status || 'sent');
        } else {
          setSuccess(true);
          setTimeout(() => navigate('/'), 1500);
        }
      } else {
        setErrorMsg(res.message || t('registrationFailed'));
      }
    } catch (err) {
      setErrorMsg(err.message || t('networkError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setVerifyingOtp(true);

    try {
      const res = await authApi.verifyPendingRegistration({
        registration_token: registrationToken,
        otp: otp.trim(),
      });
      const token = res.data?.token || res.token;
      if (token) {
        localStorage.setItem('teguzh_token', token);
        await fetchUser();
      }
      setSuccess(true);
      setTimeout(() => navigate('/'), 1500);
    } catch (err) {
      setErrorMsg(err.message || t('invalidOrExpiredOtp'));
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    setErrorMsg('');
    setResendingOtp(true);
    try {
      const res = await authApi.resendPendingRegistration({ registration_token: registrationToken });
      setResendAvailableAt(res.data?.resend_available_at);
      setSmsDeliveryStatus(res.data?.sms_delivery_status || 'sent');
    } catch (err) {
      setErrorMsg(err.message || t('resendCodeFailed'));
    } finally {
      setResendingOtp(false);
    }
  };

  return (
    <div className={`page ${styles.signupPage}`}>
      <div className={`glass-card ${styles.card}`}>
        <div className={styles.logoWrap}>
          <div className={styles.logoIcon}>
            <Bus size={24} />
          </div>
          <span className={styles.logoText}>
            Teguzh <span className={styles.amharic}>ተጓዥ</span>
          </span>
        </div>

        <h1 className={styles.title}>{t('createAccount')}</h1>
        <p className={styles.subtitle}>
          {t('signupSubtitle')}
        </p>

        {errorMsg && (
          <div className={styles.errorBox}>
            <AlertCircle size={16} />
            <span>{errorMsg}</span>
          </div>
        )}

        {success ? (
          <div className={styles.successState}>
            <CheckCircle2 size={48} className={styles.successIcon} />
            <h3>{t('welcomeToTeguzh')}</h3>
            <p>{t('accountVerifiedRedirect')}</p>
          </div>
        ) : registrationToken ? (
          /* OTP Verification Step */
          <form onSubmit={handleVerifyOtp} className={styles.form}>
            <div className={styles.otpNotice}>
              <KeyRound size={20} className={styles.otpIcon} />
              <div>
                <strong>{t('verificationCodeRequired')}</strong>
                <p>
                  {smsDeliveryStatus === 'unconfirmed'
                    ? t('smsDeliveryUnconfirmed')
                    : `${t('smsCodeSent')} ${phone}.`}
                </p>
              </div>
            </div>

            <div className={styles.inputGroup}>
              <label className={styles.label}>{t('enterSixDigitCode')}</label>
              <input
                type="text"
                required
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                placeholder="123456"
                className={styles.otpInput}
                autoFocus
              />
            </div>

            <button
              type="submit"
              disabled={verifyingOtp || otp.length < 6}
              className={`btn-primary ${styles.submitBtn}`}
            >
              <span>{verifyingOtp ? t('verifying') : t('verifyCompleteAccount')}</span>
              <ArrowRight size={16} />
            </button>
            <button
              type="button"
              onClick={handleResendOtp}
              disabled={resendingOtp || resendSeconds > 0}
              className={styles.resendBtn}
            >
              {resendingOtp
                ? t('sending')
                : resendSeconds > 0
                  ? `${t('resendCodeIn')} ${resendSeconds}s`
                  : t('resendVerificationCode')}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className={styles.form}>
            <div className={styles.inputGroup}>
              <label className={styles.label}>{t('fullName')}</label>
              <div className={styles.inputFieldWrap}>
                <User size={16} className={styles.fieldIcon} />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={t('fullNameExample')}
                  className={styles.inputWithIcon}
                />
              </div>
            </div>

            <div className={styles.inputGroup}>
              <label className={styles.label}>{t('phone')}</label>
              <div className={styles.inputFieldWrap}>
                <Phone size={16} className={styles.fieldIcon} />
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+251 911 00 00 00"
                  className={styles.inputWithIcon}
                />
              </div>
            </div>

            <div className={styles.inputGroup}>
              <label className={styles.label}>{t('email')}</label>
              <div className={styles.inputFieldWrap}>
                <Mail size={16} className={styles.fieldIcon} />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className={styles.inputWithIcon}
                />
              </div>
            </div>

            <div className={styles.row}>
              <div className={styles.inputGroup}>
                <label className={styles.label}>{t('password')}</label>
                <div className={styles.inputFieldWrap}>
                  <Lock size={16} className={styles.fieldIcon} />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={styles.inputWithIcon}
                  />
                </div>
              </div>

              <div className={styles.inputGroup}>
                <label className={styles.label}>{t('confirmPassword')}</label>
                <div className={styles.inputFieldWrap}>
                  <Lock size={16} className={styles.fieldIcon} />
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className={styles.inputWithIcon}
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={`btn-primary ${styles.submitBtn}`}
            >
              <span>{submitting ? t('creatingAccount') : t('createAccount')}</span>
              <ArrowRight size={16} />
            </button>
          </form>
        )}

        <div className={styles.footerLink}>
          <span>{t('alreadyHaveAccount')}</span>
          <Link to="/login" className={styles.loginLink}>
            {t('login')}
          </Link>
        </div>
      </div>
    </div>
  );
}
