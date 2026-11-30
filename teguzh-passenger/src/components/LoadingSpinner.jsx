import { Bus } from 'lucide-react';
import styles from './LoadingSpinner.module.css';

export default function LoadingSpinner({ text, fullPage = false }) {
  const content = (
    <div className={styles.container}>
      <div className={styles.spinnerWrapper}>
        <div className={styles.ring} />
        <div className={styles.icon}>
          <Bus size={20} />
        </div>
      </div>
      {text && <p className={styles.text}>{text}</p>}
    </div>
  );

  if (fullPage) {
    return <div className={styles.fullPage}>{content}</div>;
  }

  return content;
}
