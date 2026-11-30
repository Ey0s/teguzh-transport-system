import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Bus, Lock, Mail, ArrowRight, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useLang } from '../context/LanguageContext.jsx';
import styles from './Login.module.css';

export default function Login() {
  const { login } = useAuth();
  const { t } = useLang();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const searchParams = new URLSearchParams(location.search);
  const redirectParam = searchParams.get('redirect');
  const from = location.state?.from?.pathname || redirectParam || '/';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');

    const res = await login({ email: email.trim(), password });
    if (res.success) {
      if (from === '/booking/confirm') {
        try {
          const pendingDraft = JSON.parse(sessionStorage.getItem('teguzh_pending_booking') || 'null');
          if (pendingDraft?.trip && pendingDraft?.selectedSeats?.length) {
            navigate('/booking/confirm', { replace: true, state: pendingDraft });
          } else {
            navigate('/', { replace: true });
          }
        } catch {
          navigate('/', { replace: true });
        }
      } else {
        navigate(from, { replace: true });
      }
    } else {
      setErrorMsg(res.message || 'Invalid email or password');
    }
    setSubmitting(false);
  };

  return (
    <div className={`page ${styles.loginPage}`}>
      <div className={`glass-card ${styles.card}`}>
        <div className={styles.logoWrap}>
          <div className={styles.logoIcon}>
            <Bus size={24} />
          </div>
          <span className={styles.logoText}>
            Teguzh <span className={styles.amharic}>ተጓዥ</span>
          </span>
        </div>

        <h1 className={styles.title}>{t('welcomeBack')}</h1>
        <p className={styles.subtitle}>{t('loginSubtitle')}</p>

        {errorMsg && (
          <div className={styles.errorBox}>
            <AlertCircle size={16} />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.inputGroup}>
            <label className={styles.label}>{t('email')}</label>
            <div className={styles.inputFieldWrap}>
              <Mail size={16} className={styles.fieldIcon} />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="passenger@example.com"
                className={styles.inputWithIcon}
              />
            </div>
          </div>

          <div className={styles.inputGroup}>
            <div className={styles.labelRow}>
              <label className={styles.label}>{t('password')}</label>
              <Link to="/support?topic=password" className={styles.forgotLink}>
                {t('forgotPassword')}
              </Link>
            </div>
            <div className={styles.inputFieldWrap}>
              <Lock size={16} className={styles.fieldIcon} />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className={styles.inputWithIcon}
              />
              <button
                type="button"
                className={styles.passwordToggle}
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className={`btn-primary ${styles.submitBtn}`}
          >
            <span>{submitting ? 'Authenticating...' : t('login')}</span>
            <ArrowRight size={16} />
          </button>
        </form>

        <div className={styles.footerLink}>
          <span>{t('dontHaveAccount')}</span>
          <Link to="/signup" className={styles.signupLink}>
            {t('signup')}
          </Link>
        </div>
      </div>
    </div>
  );
}
