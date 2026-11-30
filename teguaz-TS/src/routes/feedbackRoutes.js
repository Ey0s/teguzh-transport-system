import express from 'express';
import { feedbackController } from '../controllers/feedbackController.js';
import { authenticateToken } from '../middlewares/authMiddleware.js';
import { authorizeRoles } from '../middlewares/roleMiddleware.js';
import { validate, schemas } from '../validators/index.js';

const router = express.Router();
router.post('/', authenticateToken, authorizeRoles('PASSENGER'), validate(schemas.feedback.create), feedbackController.create);
router.get('/', authenticateToken, authorizeRoles('ADMIN', 'SUPER_ADMIN', 'COMPANY_ADMIN'), feedbackController.list);
export default router;