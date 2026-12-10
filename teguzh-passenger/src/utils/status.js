const STATUS_TRANSLATION_KEYS = {
  ACTIVE: 'activeStatus',
  CANCELLED: 'cancelled',
  COMPLETED: 'completed',
  CONFIRMED: 'confirmed',
  DELAYED: 'delayed',
  EN_ROUTE: 'enRoute',
  EXPIRED: 'expired',
  IN_PROGRESS: 'inProgress',
  OPEN: 'open',
  PENDING: 'pending',
  RESERVED: 'reserved',
  RESOLVED: 'resolved',
  SCHEDULED: 'scheduled',
  USED: 'used',
};

export function getStatusLabel(status, t) {
  if (!status) return '';
  const normalized = String(status).toUpperCase();
  const translationKey = STATUS_TRANSLATION_KEYS[normalized];
  return translationKey ? t(translationKey) : normalized.replace(/_/g, ' ');
}
