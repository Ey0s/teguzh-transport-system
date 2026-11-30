import { notificationService } from '../services/notificationService.js';

export const notificationController = {
  async list(req, res, next) {
    try { res.json({ status: 'success', data: { notifications: await notificationService.list(req.user.id, req.query) } }); } catch (error) { next(error); }
  },
  async markRead(req, res, next) {
    try { res.json({ status: 'success', data: { notification: await notificationService.markRead(req.params.id, req.user.id) } }); } catch (error) { next(error); }
  },
};