import { AlertTriangle, Ticket, Tag, Info, Check } from 'lucide-react';
import { useLang } from '../context/LanguageContext.jsx';
import styles from './NotificationItem.module.css';

export default function NotificationItem({ notification, onMarkRead }) {
  const { t } = useLang();
  if (!notification) return null;

  const { id, title, message, type = 'SYSTEM', is_read, created_at } = notification;

  const getIcon = () => {
    switch (type) {
      case 'ALERT':
        return <AlertTriangle size={18} className={styles.alertIcon} />;
      case 'TICKET':
        return <Ticket size={18} className={styles.ticketIcon} />;
      case 'PROMO':
        return <Tag size={18} className={styles.promoIcon} />;
      default:
        return <Info size={18} className={styles.infoIcon} />;
    }
  };

  const formatTimeAgo = (dateStr) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();
    const diffHours = Math.floor((now - date) / (1000 * 60 * 60));
    if (diffHours < 1) return t('justNow');
    if (diffHours < 24) return `${diffHours} ${t('hoursAgo')}`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays} ${t('daysAgo')}`;
  };

  return (
    <div className={`glass-card ${styles.item} ${is_read ? styles.read : styles.unread}`}>
      <div className={styles.iconCol}>{getIcon()}</div>
      
      <div className={styles.bodyCol}>
        <div className={styles.titleRow}>
          <h4 className={styles.title}>{title}</h4>
          <span className={styles.time}>{formatTimeAgo(created_at)}</span>
        </div>
        <p className={styles.message}>{message}</p>
      </div>

      {!is_read && onMarkRead && (
        <button
          type="button"
          onClick={() => onMarkRead(id)}
          className={styles.markReadBtn}
          title={t('markAsRead')}
        >
          <Check size={16} />
        </button>
      )}
    </div>
  );
}
