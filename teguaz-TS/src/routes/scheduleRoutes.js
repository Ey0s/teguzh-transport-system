import express from 'express';
import { scheduleController } from '../controllers/scheduleController.js';
import { authenticateToken, optionalAuthenticateToken } from '../middlewares/authMiddleware.js';
import { authorizeRoles } from '../middlewares/roleMiddleware.js';

const router = express.Router();

/**
 * Public routes:
 * Passengers and operators can list active schedule calendars
 */
router.get('/', optionalAuthenticateToken, scheduleController.listAll);
router.get('/route/:routeId', optionalAuthenticateToken, scheduleController.listByRoute);

/**
 * Admin Protected routes:
 * Setting up route templates
 */
router.post(
  '/', 
  authenticateToken, 
  authorizeRoles('COMPANY_ADMIN'),
  scheduleController.createSchedule
);

export default router;
