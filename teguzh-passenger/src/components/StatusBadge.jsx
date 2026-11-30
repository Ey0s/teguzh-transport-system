import styles from './StatusBadge.module.css';

export default function StatusBadge({ status, size = 'md' }) {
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

  const formatText = (txt) => {
    return txt.replace(/_/g, ' ');
  };

  return (
    <span className={`${styles.badge} ${getStyleClass()} ${styles[size]}`}>
      <span className={styles.dot} />
      {formatText(normalized)}
    </span>
  );
}
