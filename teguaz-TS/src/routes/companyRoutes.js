import express from 'express';
import { companyController } from '../controllers/companyController.js';
import { authenticateToken } from '../middlewares/authMiddleware.js';
import { authorizeRoles } from '../middlewares/roleMiddleware.js';

const router = express.Router();

/**
 * Public routes:
 * Passengers and Web visitors can view active companies list and details
 */
router.get('/', companyController.list);
router.get('/:id', companyController.getDetails);

/**
 * Super Admin Protected routes:
 * Registering/Onboarding new tenants and auditing license states
 */
router.post(
  '/', 
  authenticateToken, 
  authorizeRoles('SUPER_ADMIN'), 
  companyController.onboard
);

router.patch(
  '/:id/status', 
  authenticateToken, 
  authorizeRoles('SUPER_ADMIN'), 
  companyController.verify
);

export default router;
