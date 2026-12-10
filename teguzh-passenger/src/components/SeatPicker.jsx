import { useLang } from '../context/LanguageContext.jsx';
import styles from './SeatPicker.module.css';

export default function SeatPicker({
  seatMap,
  selectedSeats = [],
  onSeatToggle,
  maxSeats = 5
}) {
  const { t } = useLang();

  const seats = seatMap?.seats || Array.from({ length: 49 }, (_, i) => ({
    number: i + 1,
    status: [3, 7, 11, 15, 22, 28, 33, 41, 45].includes(i + 1)
      ? 'OCCUPIED'
      : [5, 19, 36].includes(i + 1)
      ? 'RESERVED'
      : 'AVAILABLE',
  }));

  const handleSeatClick = (seat) => {
    if (seat.status === 'OCCUPIED' || seat.status === 'RESERVED') return;
    const isSelected = selectedSeats.includes(seat.number);
    if (!isSelected && selectedSeats.length >= maxSeats) {
      alert(`${t('selectMaximum')} ${maxSeats} ${t('seats').toLowerCase()}.`);
      return;
    }
    onSeatToggle(seat.number);
  };

  // Group seats into rows of 4 (2 left, aisle, 2 right) + last row of 5 if 49 seats
  const totalSeats = seats.length;
  const regularRows = Math.floor((totalSeats - 5) / 4);

  // Grouping helper
  const rows = [];
  let index = 0;
  for (let r = 0; r < regularRows; r++) {
    rows.push({
      left: [seats[index], seats[index + 1]].filter(Boolean),
      right: [seats[index + 2], seats[index + 3]].filter(Boolean),
      isBackRow: false,
    });
    index += 4;
  }
  // Back row with remaining seats
  const remaining = seats.slice(index);
  if (remaining.length > 0) {
    rows.push({
      left: remaining.slice(0, 2),
      center: remaining[2],
      right: remaining.slice(3, 5),
      isBackRow: true,
    });
  }

  const renderSeatButton = (seat) => {
    if (!seat) return null;
    const isSelected = selectedSeats.includes(seat.number);
    const isOccupied = seat.status === 'OCCUPIED';
    const isReserved = seat.status === 'RESERVED';
    const statusLabel = isOccupied
      ? t('occupied')
      : isReserved
        ? t('reserved')
        : isSelected
          ? t('selected')
          : t('available');

    let seatClass = styles.available;
    if (isOccupied) seatClass = styles.occupied;
    else if (isReserved) seatClass = styles.reserved;
    else if (isSelected) seatClass = styles.selected;

    return (
      <button
        key={seat.number}
        type="button"
        disabled={isOccupied || isReserved}
        onClick={() => handleSeatClick(seat)}
        className={`${styles.seatBtn} ${seatClass}`}
        title={`${t('seat')} ${seat.number} (${statusLabel})`}
      >
        <span className={styles.seatNum}>{seat.number}</span>
      </button>
    );
  };

  return (
    <div className={styles.pickerWrapper}>
      {/* Legend */}
      <div className={styles.legend}>
        <div className={styles.legendItem}>
          <span className={`${styles.legendBox} ${styles.available}`} />
          <span>{t('available')}</span>
        </div>
        <div className={styles.legendItem}>
          <span className={`${styles.legendBox} ${styles.selected}`} />
          <span>{t('selected')}</span>
        </div>
        <div className={styles.legendItem}>
          <span className={`${styles.legendBox} ${styles.occupied}`} />
          <span>{t('occupied')}</span>
        </div>
        <div className={styles.legendItem}>
          <span className={`${styles.legendBox} ${styles.reserved}`} />
          <span>{t('reserved')}</span>
        </div>
      </div>

      {/* Bus Container */}
      <div className={styles.busShell}>
        {/* Bus Front Cap / Windshield */}
        <div className={styles.busFront}>
          <div className={styles.windshield} />
          <div className={styles.driverSection}>
            <div className={styles.driverSeat} title={t('driverSeat')}>
              <span className={styles.driverLabel}>{t('driver')}</span>
            </div>
            <div className={styles.entryDoor}>
              <span>{t('door')}</span>
            </div>
          </div>
        </div>

        {/* Bus Cabin / Seats */}
        <div className={styles.cabin}>
          {rows.map((row, rIdx) => (
            <div key={rIdx} className={`${styles.seatRow} ${row.isBackRow ? styles.backRow : ''}`}>
              <div className={styles.leftPair}>
                {row.left.map(renderSeatButton)}
              </div>

              {row.isBackRow && row.center ? (
                <div className={styles.centerSeat}>
                  {renderSeatButton(row.center)}
                </div>
              ) : (
                <div className={styles.aisle}>
                  <span className={styles.aisleText}>{rIdx + 1}</span>
                </div>
              )}

              <div className={styles.rightPair}>
                {row.right.map(renderSeatButton)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Selected summary */}
      <div className={styles.summaryBar}>
        <div className={styles.summaryInfo}>
          <span className={styles.summaryLabel}>{t('seats')}:</span>
          <span className={styles.summaryValue}>
            {selectedSeats.length > 0 ? selectedSeats.sort((a,b)=>a-b).join(', ') : t('noneSelected')}
          </span>
        </div>
        <div className={styles.seatCount}>
          {selectedSeats.length} / {maxSeats} {t('maximumShort')}
        </div>
      </div>
    </div>
  );
}
