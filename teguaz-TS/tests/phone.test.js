import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPhoneNumberForDisplay, normalizePhoneNumber } from '../src/utils/phone.js';

test('normalizes Ethiopian local and international numbers to the same value', () => {
  assert.equal(normalizePhoneNumber('0900000001'), '+251900000001');
  assert.equal(normalizePhoneNumber('+251900000001'), '+251900000001');
});

test('formats valid Ethiopian numbers for staff display in local 09 format', () => {
  assert.equal(formatPhoneNumberForDisplay('+251900000001'), '0900000001');
  assert.equal(formatPhoneNumberForDisplay('0900000001'), '0900000001');
});
