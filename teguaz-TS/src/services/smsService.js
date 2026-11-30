import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

class ConsoleSmsProvider {
  async sendSms(phoneNumber, message, { developmentOtp } = {}) {
    console.warn('\n[DEV SMS ONLY - DO NOT ENABLE IN PRODUCTION]');
    console.warn(`To: ${phoneNumber}`);
    console.warn(message);
    console.warn('');
    return { provider: 'console' };
  }
}

class AndroidSmsGatewayProvider {
  async sendSms(phoneNumber, message) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), env.sms.timeoutMs);
    try {
      const response = await fetch(env.sms.androidGatewayUrl, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${env.sms.androidGatewayUsername}:${env.sms.androidGatewayPassword}`).toString('base64')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          textMessage: { text: message },
          phoneNumbers: [phoneNumber],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const error = new Error(`Android SMS Gateway returned HTTP ${response.status}`);
        error.providerStatus = response.status;
        throw error;
      }
      return { provider: 'android_gateway' };
    } catch (error) {
      error.code = error.name === 'AbortError' ? 'SMS_GATEWAY_TIMEOUT' : (error.code || 'SMS_GATEWAY_UNAVAILABLE');
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
}

class SmsEthiopiaProvider {
  async sendSms(phoneNumber, message) {
    if (!env.sms.smsethiopiaApiKey) {
      const error = new AppError('SMSEthiopia API key is not configured.', 503);
      error.code = 'SMS_GATEWAY_CONFIGURATION_ERROR';
      throw error;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), env.sms.timeoutMs);
    try {
      const response = await fetch('https://smsethiopia.com/api/sms/send', {
        method: 'POST',
        headers: {
          KEY: env.sms.smsethiopiaApiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          msisdn: phoneNumber.replace(/\D/g, ''),
          text: message,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const error = new Error(`SMSEthiopia returned HTTP ${response.status}`);
        error.providerStatus = response.status;
        throw error;
      }

      let result;
      try {
        result = await response.json();
      } catch {
        const error = new Error('SMSEthiopia returned an invalid response');
        error.code = 'SMS_GATEWAY_INVALID_RESPONSE';
        error.httpStatus = response.status;
        throw error;
      }

      if (result?.sent !== true && result?.status !== 'success') {
        const error = new Error('SMSEthiopia rejected the SMS request');
        error.code = 'SMS_GATEWAY_REJECTED';
        error.httpStatus = response.status;
        throw error;
      }
      return { provider: 'smsethiopia' };
    } catch (error) {
      const causeCode = error.cause?.code;
      const timedOut = error.name === 'AbortError'
        || error.name === 'TimeoutError'
        || ['ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT'].includes(causeCode);
      if (timedOut) {
        error.code = 'SMS_GATEWAY_TIMEOUT';
      } else if (!['SMS_GATEWAY_INVALID_RESPONSE', 'SMS_GATEWAY_REJECTED'].includes(error.code)) {
        error.code = 'SMS_GATEWAY_UNAVAILABLE';
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
}

const providers = {
  console: new ConsoleSmsProvider(),
  android_gateway: new AndroidSmsGatewayProvider(),
  smsethiopia: new SmsEthiopiaProvider(),
};

export const smsService = {
  async sendSms(phoneNumber, message, options = {}) {
    const provider = providers[env.sms.provider];
    if (!provider) {
      const error = new AppError('SMS provider is not configured.', 503);
      error.code = 'SMS_PROVIDER_CONFIGURATION_ERROR';
      throw error;
    }
    if (env.sms.provider === 'console' && env.nodeEnv !== 'production' && options.developmentOtp) {
      console.info(`[DEV OTP] ${phoneNumber}: ${options.developmentOtp}`);
    }
    try {
      return await provider.sendSms(phoneNumber, message, options);
    } catch (error) {
      console.error('SMS provider request failed:', {
        provider: env.sms.provider,
        code: error.code || 'SMS_GATEWAY_UNAVAILABLE',
        httpStatus: error.providerStatus || error.httpStatus || null,
        errorName: error.name || null,
        causeCode: error.cause?.code || null,
      });
      throw error;
    }
  },
};
