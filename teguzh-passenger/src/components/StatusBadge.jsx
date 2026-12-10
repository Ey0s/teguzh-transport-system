import { useLang } from '../context/LanguageContext.jsx';
import { getStatusLabel } from '../utils/status.js';
import styles from './StatusBadge.module.css';

export default function StatusBadge({ status, size = 'md' }) {
  const { t } = useLang();
  if (!status) return null;

  const normalized = String(status).toUpperCase();

  const getStyleClass = () => {
    switch (normalized) {
      case 'CONFIRMED':
      case 'COMPLETED':
      case 'ACTIVE':
      case 'RESOLVED':
        return styles.success;
      case 'SCHEDULED':
      case 'EN_ROUTE':
      case 'IN_PROGRESS':
        return styles.info;
      case 'PENDING':
      case 'OPEN':
      case 'RESERVED':
      case 'DELAYED':
        return styles.warning;
      case 'CANCELLED':
      case 'EXPIRED':
      case 'USED':
        return styles.danger;
      default:
        return styles.neutral;
    }
  };

  return (
    <span className={`${styles.badge} ${getStyleClass()} ${styles[size]}`}>
      <span className={styles.dot} />
      {getStatusLabel(normalized, t)}
    </span>
  );
}
