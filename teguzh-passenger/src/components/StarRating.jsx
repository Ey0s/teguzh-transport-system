import { useState } from 'react';
import { Star } from 'lucide-react';
import styles from './StarRating.module.css';

export default function StarRating({ value = 0, onChange, readonly = false, size = 22 }) {
  const [hoverValue, setHoverValue] = useState(0);

  const displayValue = hoverValue || value;

  return (
    <div className={styles.starRating} onMouseLeave={() => !readonly && setHoverValue(0)}>
      {[1, 2, 3, 4, 5].map((star) => {
        const isFilled = star <= displayValue;
        return (
          <button
            type="button"
            key={star}
            disabled={readonly}
            className={`${styles.starBtn} ${isFilled ? styles.filled : styles.empty} ${readonly ? styles.readonly : ''}`}
            onClick={() => !readonly && onChange && onChange(star)}
            onMouseEnter={() => !readonly && setHoverValue(star)}
            aria-label={`${star} star`}
          >
            <Star size={size} fill={isFilled ? 'currentColor' : 'none'} strokeWidth={1.75} />
          </button>
        );
      })}
    </div>
  );
}
