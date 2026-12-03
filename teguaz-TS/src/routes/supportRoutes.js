import express from 'express';
import { supportController } from '../controllers/supportController.js';
import { authenticateToken } from '../middlewares/authMiddleware.js';
import { authorizeRoles } from '../middlewares/roleMiddleware.js';
import { validate, schemas } from '../validators/index.js';

const router = express.Router();
router.use(authenticateToken);
router.post('/', authorizeRoles('PASSENGER', 'COMPANY_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'INSPECTOR'), validate(schemas.support.create), supportController.create);
router.get('/', authorizeRoles('PASSENGER', 'COMPANY_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'INSPECTOR'), supportController.list);
router.patch('/:id/company', authorizeRoles('PASSENGER'), validate(schemas.support.assignCompany), supportController.assignCompany);
router.patch('/:id/status', authorizeRoles('COMPANY_ADMIN', 'ADMIN', 'SUPER_ADMIN'), validate(schemas.support.status), supportController.updateStatus);
export default router;