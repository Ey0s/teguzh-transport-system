/**
 * In-memory log of tickets scanned during the current session.
 * Persists across tab navigation without hitting the network.
 */
import React, { createContext, useState, useContext, useCallback } from 'react';

const BoardingLogContext = createContext(null);

export const BoardingLogProvider = ({ children }) => {
  const [entries, setEntries] = useState([]);

  const addEntry = useCallback((scanResult) => {
    setEntries((prev) => [
      {
        id:           scanResult.ticket?.id ?? String(Date.now()),
        ticketNumber: scanResult.ticket?.ticket_number ?? '—',
        passengerName:scanResult.ticket?.passenger_name ?? '—',
        seat:         scanResult.ticket?.seat_number ?? '—',
        origin:       scanResult.ticket?.origin ?? '',
        destination:  scanResult.ticket?.destination ?? '',
        status:       scanResult.ticket?.status ?? 'USED',
        scannedAt:    new Date().toISOString(),
        outcome:      'success',
      },
      ...prev,
    ]);
  }, []);

  const addError = useCallback((qrCode, errorMessage) => {
    setEntries((prev) => [
      {
        id:           `err-${Date.now()}`,
        ticketNumber: qrCode ?? '—',
        passengerName:'—',
        seat:         '—',
        status:       'ERROR',
        scannedAt:    new Date().toISOString(),
        outcome:      'error',
        errorMessage,
      },
      ...prev,
    ]);
  }, []);

  const clearLog = useCallback(() => setEntries([]), []);

  return (
    <BoardingLogContext.Provider value={{ entries, addEntry, addError, clearLog }}>
      {children}
    </BoardingLogContext.Provider>
  );
};

export const useBoardingLog = () => {
  const ctx = useContext(BoardingLogContext);
  if (!ctx) throw new Error('useBoardingLog must be used inside BoardingLogProvider');
  return ctx;
};
