import express from 'express';
import { notificationController } from '../controllers/notificationController.js';
import { authenticateToken } from '../middlewares/authMiddleware.js';

const router = express.Router();
router.use(authenticateToken);
router.get('/', notificationController.list);
router.patch('/:id/read', notificationController.markRead);
export default router;