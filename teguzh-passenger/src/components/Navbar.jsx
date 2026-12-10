import { useState, useEffect, useRef } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Bus, Bell, User, LogOut, Settings, Ticket, Globe, Menu, X, BookOpen, Headphones, MapPin } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useLang } from '../context/LanguageContext.jsx';
import { useNotifications } from '../context/NotificationContext.jsx';
import styles from './Navbar.module.css';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { t, lang, setLanguage } = useLang();
  const { unreadCount } = useNotifications();
  const [scrolled, setScrolled] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const dropdownRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = () => {
    logout();
    setDropdownOpen(false);
    setMobileOpen(false);
    navigate('/');
  };

  const closeMobile = () => setMobileOpen(false);

  const navItems = user ? [
    { to: '/', label: t('home'), icon: <MapPin size={16} /> },
    { to: '/my-bookings', label: t('myBookings'), icon: <BookOpen size={16} /> },
    { to: '/my-tickets', label: t('myTickets'), icon: <Ticket size={16} /> },
    { to: '/support', label: t('support'), icon: <Headphones size={16} /> },
  ] : [
    { to: '/', label: t('home'), icon: <MapPin size={16} /> },
  ];

  return (
    <nav className={`${styles.navbar} ${scrolled ? styles.scrolled : ''}`}>
      <div className={styles.navInner}>
        {/* Logo */}
        <Link to="/" className={styles.logo}>
          <div className={styles.logoIcon}>
            <Bus size={20} />
          </div>
          <span className={styles.logoText}>
            Teguzh
            <span className={styles.logoTextAmharic}>ተጓዥ</span>
          </span>
        </Link>

        {/* Desktop Nav Links */}
        <div className={styles.navLinks}>
          {navItems.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => `${styles.navLink} ${isActive ? styles.active : ''}`}
            >
              {item.icon}
              {item.label}
            </NavLink>
          ))}
        </div>

        {/* Actions */}
        <div className={styles.navActions}>
          {/* Language Toggle */}
          <label className={styles.languageSelectWrap}>
            <Globe size={14} />
            <select
              className={styles.langToggle}
              value={lang}
              onChange={(event) => setLanguage(event.target.value)}
              aria-label={t('chooseLanguage')}
            >
              <option value="en">English</option>
              <option value="am">አማርኛ</option>
              <option value="om">Afaan Oromoo</option>
            </select>
          </label>

          {user && (
            <>
              {/* Notification Bell */}
              <Link to="/notifications" className={styles.notifBtn}>
                <Bell size={20} />
                {unreadCount > 0 && (
                  <span className={styles.notifBadge}>{unreadCount > 9 ? '9+' : unreadCount}</span>
                )}
              </Link>

              {/* User Menu */}
              <div className={styles.userMenu} ref={dropdownRef}>
                <button className={styles.userBtn} onClick={() => setDropdownOpen(!dropdownOpen)}>
                  <div className={styles.userAvatar}>
                    {user.full_name?.charAt(0)?.toUpperCase() || 'U'}
                  </div>
                  <span className={styles.userName}>{user.full_name?.split(' ')[0]}</span>
                </button>

                {dropdownOpen && (
                  <div className={styles.dropdown}>
                    <Link to="/profile" className={styles.dropdownItem} onClick={() => setDropdownOpen(false)}>
                      <User size={16} />
                      {t('profile')}
                    </Link>
                    <Link to="/my-bookings" className={styles.dropdownItem} onClick={() => setDropdownOpen(false)}>
                      <BookOpen size={16} />
                      {t('myBookings')}
                    </Link>
                    <Link to="/my-tickets" className={styles.dropdownItem} onClick={() => setDropdownOpen(false)}>
                      <Ticket size={16} />
                      {t('myTickets')}
                    </Link>
                    <div className={styles.dropdownDivider} />
                    <button className={`${styles.dropdownItem} ${styles.danger}`} onClick={handleLogout}>
                      <LogOut size={16} />
                      {t('logout')}
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {!user && (
            <>
              <Link to="/login" className={styles.loginBtn}>{t('login')}</Link>
              <Link to="/signup" className={styles.signupBtn}>{t('signup')}</Link>
            </>
          )}

          {/* Mobile Toggle */}
          <button className={styles.mobileToggle} onClick={() => setMobileOpen(!mobileOpen)}>
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileOpen && (
        <div className={styles.mobileMenu}>
          {navItems.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => `${styles.navLink} ${isActive ? styles.active : ''}`}
              onClick={closeMobile}
            >
              {item.icon}
              {item.label}
            </NavLink>
          ))}
          {!user && (
            <>
              <Link to="/login" className={styles.navLink} onClick={closeMobile}>{t('login')}</Link>
              <Link to="/signup" className={styles.navLink} onClick={closeMobile}>{t('signup')}</Link>
            </>
          )}
          {user && (
            <>
              <Link to="/notifications" className={styles.navLink} onClick={closeMobile}>
                <Bell size={16} />
                {t('notifications')} {unreadCount > 0 && `(${unreadCount})`}
              </Link>
              <Link to="/profile" className={styles.navLink} onClick={closeMobile}>
                <User size={16} />
                {t('profile')}
              </Link>
              <button className={`${styles.navLink} ${styles.danger}`} onClick={handleLogout}>
                <LogOut size={16} />
                {t('logout')}
              </button>
            </>
          )}
        </div>
      )}
    </nav>
  );
}
