import express from 'express';
import { analyticsController } from '../controllers/analyticsController.js';
import { authenticateToken } from '../middlewares/authMiddleware.js';
import { authorizeRoles } from '../middlewares/roleMiddleware.js';

const router = express.Router();
const adminRoles = authorizeRoles('ADMIN', 'SUPER_ADMIN', 'COMPANY_ADMIN');

router.get('/', authenticateToken, adminRoles, analyticsController.summary);
router.get('/operational-report', authenticateToken, adminRoles, analyticsController.operationalReport);
router.get('/csv', authenticateToken, adminRoles, analyticsController.csv);

// Super Admin platform governance endpoints
router.get('/audit-logs', authenticateToken, authorizeRoles('SUPER_ADMIN'), analyticsController.auditLogs);
router.get('/finance', authenticateToken, authorizeRoles('SUPER_ADMIN'), analyticsController.finance);
router.get('/companies-comparison', authenticateToken, authorizeRoles('SUPER_ADMIN'), analyticsController.companiesComparison);
router.get('/platform-config', authenticateToken, authorizeRoles('SUPER_ADMIN'), analyticsController.getPlatformConfig);
router.patch('/platform-config', authenticateToken, authorizeRoles('SUPER_ADMIN'), analyticsController.updatePlatformConfig);

export default router;