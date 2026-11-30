import { notificationRepository } from '../repositories/notificationRepository.js';
import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';

export const notificationService = {
  list(userId, query) {
    return notificationRepository.findForUser(userId, {
      unreadOnly: query.unread === 'true',
      limit:      query.limit,
    });
  },

  async markRead(id, userId) {
    const notification = await notificationRepository.markRead(id, userId);
    if (!notification) throw new AppError('Notification not found.', 404);
    return notification;
  },

  /**
   * Retry notifications that previously failed delivery.
   *
   * The `deliver` callback is injected by the caller so this service layer
   * stays transport-agnostic (push, SMS, email, etc.).  The callback receives
   * the full notification row and should throw on failure.
   *
   * @param {(notification: object) => Promise<void>} deliver
   * @param {{ limit?: number }} [options]
   * @returns {Promise<{ retried: number, succeeded: number, failed: number }>}
   */
  async retryFailed(deliver, { limit = 50 } = {}) {
    if (typeof deliver !== 'function') {
      throw new TypeError('retryFailed: deliver must be a function');
    }

    const retryable = await notificationRepository.findRetryable(limit);
    let succeeded = 0;
    let failed    = 0;

    for (const notification of retryable) {
      try {
        await deliver(notification);
        await notificationRepository.markDelivered(notification.id);
        succeeded += 1;
      } catch (err) {
        // Stay failed — another retry attempt will pick it up next time.
        logger.warn('Notification retry failed', {
          notification_id: notification.id,
          user_id:         notification.user_id,
          error:           err.message,
        });
        failed += 1;
      }
    }

    return { retried: retryable.length, succeeded, failed };
  },
};
