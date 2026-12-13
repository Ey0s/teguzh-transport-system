import { smsJobRepository } from '../repositories/smsJobRepository.js';
import { smsService } from './smsService.js';
import { logger } from '../utils/logger.js';
import { formatTicketSms } from '../utils/ticketSms.js';

export const ticketSmsService = {
  async sendConfirmedTicketSms(booking) {
    if (!booking.passenger_phone) throw new Error('Passenger phone number is missing.');

    const message = formatTicketSms(booking);
    const job = await smsJobRepository.create({
      phone_number: booking.passenger_phone,
      message,
    });
    await smsJobRepository.markProcessing(job.id);

    try {
      await smsService.sendSms(booking.passenger_phone, message);
    } catch (error) {
      try {
        await smsJobRepository.markFailed(job.id, error.code || 'provider_error');
      } catch (trackingError) {
        logger.error('Ticket SMS failure status could not be recorded', {
          sms_job_id: job.id,
          name: trackingError.name,
          code: trackingError.code,
          message: trackingError.message,
        });
      }
      throw error;
    }

    await smsJobRepository.markSent(job.id);
  },
};
