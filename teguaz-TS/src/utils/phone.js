export function normalizePhoneNumber(value, defaultCountryCode = '251') {
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  let digits = trimmed.replace(/[\s().-]/g, '');
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  if (!digits.startsWith('+')) {
    digits = digits.startsWith('0')
      ? `+${defaultCountryCode}${digits.slice(1)}`
      : `+${defaultCountryCode}${digits}`;
  }

  if (!/^\+[1-9]\d{7,14}$/.test(digits)) return null;
  return digits;
}

export function formatPhoneNumberForDisplay(value, defaultCountryCode = '251') {
  const normalized = normalizePhoneNumber(value, defaultCountryCode);
  if (!normalized) return value;
  return normalized.startsWith('+251') ? `0${normalized.slice(4)}` : normalized;
}
