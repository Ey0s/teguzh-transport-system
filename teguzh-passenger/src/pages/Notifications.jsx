import { useState } from 'react';
import { Bell, CheckCheck, Filter } from 'lucide-react';
import { useNotifications } from '../context/NotificationContext.jsx';
import { useLang } from '../context/LanguageContext.jsx';
import NotificationItem from '../components/NotificationItem.jsx';
import styles from './Notifications.module.css';

export default function Notifications() {
  const { notifications, unreadCount, markRead, markAllRead } = useNotifications();
  const { t } = useLang();
  const [filterType, setFilterType] = useState('ALL');

  const filtered = notifications.filter((n) => {
    if (filterType === 'ALL') return true;
    return n.type === filterType;
  });

  return (
    <div className={`page ${styles.notifPage}`}>
      <div className="container">
        <div className={styles.header}>
          <div>
            <div className={styles.titleWrap}>
              <h1 className={styles.title}>{t('notifications')}</h1>
              {unreadCount > 0 && (
                <span className={styles.unreadBadge}>{unreadCount} new</span>
              )}
            </div>
            <p className={styles.subtitle}>
              Trip alerts, departure reminders, and reservation status updates.
            </p>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className={`btn-secondary ${styles.markAllBtn}`}
            >
              <CheckCheck size={16} />
              <span>{t('markAllRead')}</span>
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className={styles.filterBar}>
          {['ALL', 'ALERT', 'TICKET', 'PROMO', 'SYSTEM'].map((type) => (
            <button
              key={type}
              type="button"
              className={`${styles.filterPill} ${filterType === type ? styles.filterActive : ''}`}
              onClick={() => setFilterType(type)}
            >
              {type === 'ALL' ? t('allNotifications') : type}
            </button>
          ))}
        </div>

        {/* Notifications List */}
        {filtered.length === 0 ? (
          <div className={`glass-card ${styles.emptyState}`}>
            <Bell size={44} className={styles.emptyIcon} />
            <h3>{t('noNotifications')}</h3>
            <p>You're all caught up with your travel alerts and receipts.</p>
          </div>
        ) : (
          <div className={styles.notifList}>
            {filtered.map((n) => (
              <NotificationItem
                key={n.id}
                notification={n}
                onMarkRead={markRead}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
