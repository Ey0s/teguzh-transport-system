import { useEffect, useState } from 'react';
import { User, Phone, Mail, Calendar, ShieldCheck, KeyRound, LogOut, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useLang } from '../context/LanguageContext.jsx';
import { authApi } from '../api/auth.js';
import { bookingsApi } from '../api/bookings.js';
import styles from './Profile.module.css';

export default function Profile() {
  const { user, logout } = useAuth();
  const { t, lang } = useLang();

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdLoading, setPwdLoading] = useState(false);
  const [pwdMsg, setPwdMsg] = useState(null);
  const [pwdError, setPwdError] = useState(null);
  const [stats, setStats] = useState({ completed: 0, active: 0 });

  useEffect(() => {
    let active = true;
    bookingsApi.getMyBookings()
      .then((res) => {
        if (!active) return;
        const bookings = res.data?.bookings || [];
        setStats({
          completed: bookings.filter((booking) => booking.booking_status === 'COMPLETED' || booking.trip_status === 'COMPLETED').length,
          active: bookings.filter((booking) => ['PENDING', 'CONFIRMED'].includes(booking.booking_status)).length,
        });
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwdMsg(null);
    setPwdError(null);

    if (newPassword !== confirmPassword) {
      setPwdError(t('newPasswordsMismatch'));
      return;
    }

    setPwdLoading(true);
    try {
      await authApi.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setPwdMsg(t('passwordUpdated'));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPwdError(err.message || t('passwordUpdateFailed'));
    } finally {
      setPwdLoading(false);
    }
  };

  const initial = user?.full_name?.charAt(0)?.toUpperCase() || 'M';

  return (
    <div className={`page ${styles.profilePage}`}>
      <div className="container">
        <div className={styles.header}>
          <h1 className={styles.title}>{t('myProfile')}</h1>
          <p className={styles.subtitle}>
            {t('profileSubtitle')}
          </p>
        </div>

        <div className={styles.grid}>
          {/* User Card */}
          <div className={`glass-card ${styles.userCard}`}>
            <div className={styles.avatarBig}>{initial}</div>
            <h2 className={styles.userName}>{user?.full_name || t('passenger')}</h2>
            <span className={styles.userRole}>{t('verifiedPassenger')}</span>

            <div className={styles.userInfoList}>
              <div className={styles.infoRow}>
                <Mail size={16} />
                <span>{user?.email || t('emailUnavailable')}</span>
              </div>
              <div className={styles.infoRow}>
                <Phone size={16} />
                <span>{user?.phone || t('phoneUnavailable')}</span>
              </div>
              <div className={styles.infoRow}>
                <Calendar size={16} />
                <span>{user?.created_at ? `${t('memberSinceLabel')} ${new Date(user.created_at).toLocaleDateString(lang === 'am' ? 'am-ET' : lang === 'om' ? 'om-ET' : 'en')}` : t('teguzhPassenger')}</span>
              </div>
              <div className={styles.infoRow}>
                <ShieldCheck size={16} className={styles.verifiedIcon} />
                <span className={styles.verifiedText}>{t('phoneVerified')}</span>
              </div>
            </div>

            <button type="button" onClick={logout} className={`btn-secondary ${styles.logoutBtn}`}>
              <LogOut size={16} />
              <span>{t('logout')}</span>
            </button>
          </div>

          {/* Travel Stats & Security */}
          <div className={styles.rightCol}>
            {/* Travel Stats Strip */}
            <div className={styles.statsGrid}>
              <div className={`glass-card ${styles.statBox}`}>
                <span className={styles.statNum}>{stats.completed}</span>
                <span className={styles.statLabel}>{t('completedTrips')}</span>
              </div>
              <div className={`glass-card ${styles.statBox}`}>
                <span className={styles.statNum}>Teguzh</span>
                <span className={styles.statLabel}>{t('digitalTravelAccount')}</span>
              </div>
              <div className={`glass-card ${styles.statBox}`}>
                <span className={styles.statNum}>{stats.active}</span>
                <span className={styles.statLabel}>{t('activeReservation')}</span>
              </div>
            </div>

            {/* Change Password Card */}
            <div className={`glass-card ${styles.passwordCard}`}>
              <div className={styles.cardHeader}>
                <KeyRound size={20} className={styles.keyIcon} />
                <h3 className={styles.cardTitle}>{t('changePassword')}</h3>
              </div>

              {pwdMsg && (
                <div className={styles.successMsg}>
                  <CheckCircle2 size={16} />
                  <span>{pwdMsg}</span>
                </div>
              )}

              {pwdError && (
                <div className={styles.errorMsg}>
                  <span>{pwdError}</span>
                </div>
              )}

              <form onSubmit={handlePasswordChange} className={styles.pwdForm}>
                <div className={styles.inputGroup}>
                  <label className={styles.label}>{t('currentPassword')}</label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </div>

                <div className={styles.inputGroup}>
                  <label className={styles.label}>{t('newPassword')}</label>
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </div>

                <div className={styles.inputGroup}>
                  <label className={styles.label}>{t('confirmPassword')}</label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </div>

                <button
                  type="submit"
                  disabled={pwdLoading}
                  className={`btn-primary ${styles.pwdBtn}`}
                >
                  {pwdLoading ? t('updating') : t('save')}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
