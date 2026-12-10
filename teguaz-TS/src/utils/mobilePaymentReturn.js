import { AppError } from './AppError.js';

export function buildMobilePaymentRedirectUrl(deepLink, transactionReference) {
  let redirectUrl;
  try {
    redirectUrl = new URL(deepLink);
  } catch {
    throw new AppError('Mobile payment return deep link is invalid.', 500);
  }

  if (!redirectUrl.hostname || ['http:', 'https:'].includes(redirectUrl.protocol)) {
    throw new AppError('Mobile payment return deep link must use the app URL scheme.', 500);
  }

  redirectUrl.searchParams.set('tx_ref', transactionReference);
  return redirectUrl.toString();
}
