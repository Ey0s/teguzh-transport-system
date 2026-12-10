import * as WebBrowser from 'expo-web-browser';
import { PAYMENT_RETURN_URL } from '../constants/Config';
import { colors } from '../theme/colors';

export async function openChapaCheckout(checkoutUrl) {
  let url;
  try {
    url = new URL(checkoutUrl);
  } catch {
    throw new Error('Chapa returned an invalid checkout URL.');
  }

  if (url.protocol !== 'https:') {
    throw new Error('Chapa checkout must use a secure HTTPS URL.');
  }

  return WebBrowser.openAuthSessionAsync(checkoutUrl, PAYMENT_RETURN_URL, {
    dismissButtonStyle: 'done',
    showTitle: true,
    toolbarColor: colors.primaryDark,
  });
}
