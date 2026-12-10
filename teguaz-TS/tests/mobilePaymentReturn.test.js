import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMobilePaymentRedirectUrl } from '../src/utils/mobilePaymentReturn.js';
import { schemas } from '../src/validators/index.js';

test('builds a Teguzh deep link with the Chapa transaction reference', () => {
  assert.equal(
    buildMobilePaymentRedirectUrl('teguzh://payment-return', 'TEG-123'),
    'teguzh://payment-return?tx_ref=TEG-123'
  );
});

test('rejects web URLs as mobile app redirect targets', () => {
  assert.throws(
    () => buildMobilePaymentRedirectUrl('https://example.com/return', 'TEG-123'),
    { statusCode: 500, message: 'Mobile payment return deep link must use the app URL scheme.' }
  );
});

test('accepts the mobile checkout flag in payment requests', () => {
  const parsed = schemas.booking.payment.parse({ payment_method: 'CHAPA', mobile_checkout: true });
  assert.equal(parsed.mobile_checkout, true);
});
