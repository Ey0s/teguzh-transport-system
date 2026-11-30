import express from 'express';
import { routeController } from '../controllers/routeController.js';
import { authenticateToken, optionalAuthenticateToken } from '../middlewares/authMiddleware.js';
import { authorizeRoles } from '../middlewares/roleMiddleware.js';

const router = express.Router();

router.get('/suggestions', routeController.suggestions);
router.get('/popular', routeController.getPopular);

/**
 * Public routes: Any passenger can list routes
 */
router.get('/', optionalAuthenticateToken, routeController.listRoutes);

/**
 * Restricted routes: Company Admin, Admin, or Super Admin only
 * Permitting Company Admins to register new routes dynamically for scheduling
 */
router.post(
  '/', 
  authenticateToken,
  authorizeRoles('COMPANY_ADMIN'),
  routeController.createRoute
);

export default router;
