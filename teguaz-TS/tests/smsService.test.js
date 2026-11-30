import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SMS_PROVIDER = 'smsethiopia';
process.env.SMSETHIOPIA_API_KEY = 'test-api-key';
process.env.NODE_ENV = 'development';

const { smsService } = await import('../src/services/smsService.js');

test('sends SMS to SMSEthiopia using its documented API format', async () => {
  const originalFetch = globalThis.fetch;
  const originalConsoleInfo = console.info;
  let request;
  let devOtpLogged = false;
  globalThis.fetch = async (url, options) => {
    request = { url, ...options };
    return { ok: true, json: async () => ({ sent: true }) };
  };
  console.info = () => {
    devOtpLogged = true;
  };

  try {
    const result = await smsService.sendSms('+251900000001', 'Your code is 123456', { developmentOtp: '123456' });

    assert.equal(result.provider, 'smsethiopia');
    assert.equal(devOtpLogged, false);
    assert.equal(request.url, 'https://smsethiopia.com/api/sms/send');
    assert.equal(request.headers.KEY, 'test-api-key');
    assert.deepEqual(JSON.parse(request.body), {
      msisdn: '251900000001',
      text: 'Your code is 123456',
    });
  } finally {
    globalThis.fetch = originalFetch;
    console.info = originalConsoleInfo;
  }
});

test('rejects unsuccessful SMSEthiopia responses', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ sent: false, status: 'failed' }),
  });

  try {
    await assert.rejects(
      smsService.sendSms('+251900000001', 'Your code is 123456'),
      (error) => error.code === 'SMS_GATEWAY_REJECTED',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('reports gateway connection timeouts with their underlying diagnostic code', async () => {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  let diagnostic;
  globalThis.fetch = async () => {
    const error = new TypeError('fetch failed');
    error.cause = Object.assign(new Error('connect timeout'), { code: 'UND_ERR_CONNECT_TIMEOUT' });
    throw error;
  };
  console.error = (_message, details) => {
    diagnostic = details;
  };

  try {
    await assert.rejects(
      smsService.sendSms('+251900000001', 'Your code is 123456'),
      (error) => error.code === 'SMS_GATEWAY_TIMEOUT',
    );
    assert.equal(diagnostic.causeCode, 'UND_ERR_CONNECT_TIMEOUT');
    assert.equal(diagnostic.errorName, 'TypeError');
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
  }
});

test('reports the HTTP status when the provider returns invalid JSON', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => { throw new SyntaxError('invalid JSON'); },
  });

  try {
    await assert.rejects(
      smsService.sendSms('+251900000001', 'Your code is 123456'),
      (error) => error.code === 'SMS_GATEWAY_INVALID_RESPONSE' && error.httpStatus === 200,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
