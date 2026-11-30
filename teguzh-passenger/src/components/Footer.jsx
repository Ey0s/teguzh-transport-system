import { Link } from 'react-router-dom';
import { Bus, Heart, Shield, Phone, Mail, MapPin } from 'lucide-react';
import { useLang } from '../context/LanguageContext.jsx';
import styles from './Footer.module.css';

export default function Footer() {
  const { t } = useLang();
  const currentYear = new Date().getFullYear();

  return (
    <footer className={styles.footer}>
      <div className={`container ${styles.footerContainer}`}>
        <div className={styles.grid}>
          {/* Brand Info */}
          <div className={styles.brandCol}>
            <Link to="/" className={styles.logo}>
              <div className={styles.logoIcon}>
                <Bus size={20} />
              </div>
              <span className={styles.logoText}>
                Teguzh
                <span className={styles.logoTextAmharic}>ተጓዥ</span>
              </span>
            </Link>
            <p className={styles.about}>{t('footerAbout')}</p>
            <div className={styles.badgeRow}>
              <div className={styles.trustBadge}>
                <Shield size={14} />
                <span>Verified Operators</span>
              </div>
            </div>
          </div>

          {/* Quick Links */}
          <div className={styles.linkCol}>
            <h4 className={styles.colTitle}>{t('quickLinks')}</h4>
            <ul className={styles.linkList}>
              <li><Link to="/">{t('home')}</Link></li>
              <li><Link to="/my-bookings">{t('myBookings')}</Link></li>
              <li><Link to="/my-tickets">{t('myTickets')}</Link></li>
              <li><Link to="/support">{t('support')}</Link></li>
            </ul>
          </div>

          {/* Popular Destinations */}
          <div className={styles.linkCol}>
            <h4 className={styles.colTitle}>{t('popularRoutes')}</h4>
            <ul className={styles.linkList}>
              <li><Link to="/search?origin=Addis+Ababa&destination=Hawassa">Addis Ababa → Hawassa</Link></li>
              <li><Link to="/search?origin=Addis+Ababa&destination=Bahir+Dar">Addis Ababa → Bahir Dar</Link></li>
              <li><Link to="/search?origin=Addis+Ababa&destination=Dire+Dawa">Addis Ababa → Dire Dawa</Link></li>
              <li><Link to="/search?origin=Addis+Ababa&destination=Gondar">Addis Ababa → Gondar</Link></li>
            </ul>
          </div>

          {/* Contact & Support */}
          <div className={styles.linkCol}>
            <h4 className={styles.colTitle}>{t('contact')}</h4>
            <div className={styles.contactItem}>
              <MapPin size={16} />
              <span>Bole Road, Addis Ababa, Ethiopia</span>
            </div>
            <div className={styles.contactItem}>
              <Phone size={16} />
              <span>+251 911 00 22 33 / 8200</span>
            </div>
            <div className={styles.contactItem}>
              <Mail size={16} />
              <span>support@teguzh.et</span>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className={styles.bottomBar}>
          <p className={styles.copyright}>
            &copy; {currentYear} Teguzh (ተጓዥ). {t('allRightsReserved')}
          </p>
          <div className={styles.bottomLinks}>
            <a href="#terms">{t('terms')}</a>
            <span className={styles.dot}>•</span>
            <a href="#privacy">{t('privacy')}</a>
          </div>
        </div>
      </div>
    </footer>
  );
}
