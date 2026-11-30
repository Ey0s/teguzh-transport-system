import { supportService } from '../services/supportService.js';

export const supportController = {
  async create(req, res, next) { try { res.status(201).json({ status: 'success', data: { request: await supportService.create(req.user.id, req.body) } }); } catch (error) { next(error); } },
  async list(req, res, next) { try { res.json({ status: 'success', data: { requests: await supportService.list(req.user) } }); } catch (error) { next(error); } },
  async updateStatus(req, res, next) { try { res.json({ status: 'success', data: { request: await supportService.updateStatus(req.params.id, req.body.status, req.user) } }); } catch (error) { next(error); } },
};