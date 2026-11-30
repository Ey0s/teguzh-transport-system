import { feedbackService } from '../services/feedbackService.js';

export const feedbackController = {
  async create(req, res, next) { try { res.status(201).json({ status: 'success', data: { feedback: await feedbackService.create(req.user.id, { tripId: req.body.trip_id, rating: req.body.rating, message: req.body.message }) } }); } catch (error) { next(error); } },
  async list(req, res, next) { try { res.json({ status: 'success', data: { feedback: await feedbackService.list(req.user, req.query) } }); } catch (error) { next(error); } },
};