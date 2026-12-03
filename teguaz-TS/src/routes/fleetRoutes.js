import express from 'express';
import { fleetController } from '../controllers/fleetController.js';
import { authenticateToken } from '../middlewares/authMiddleware.js';
import { authorizeRoles } from '../middlewares/roleMiddleware.js';

const router = express.Router();

router.use(authenticateToken);

// ── Buses ──────────────────────────────────────────────────────────────
router.post('/buses',
  authorizeRoles('COMPANY_ADMIN', 'SUPER_ADMIN'),
  fleetController.addBus);

router.get('/buses',
  authorizeRoles('COMPANY_ADMIN', 'ADMIN', 'SUPER_ADMIN'),
  fleetController.listBuses);

router.patch('/buses/:id/status',
  authorizeRoles('COMPANY_ADMIN', 'SUPER_ADMIN'),
  fleetController.updateBusStatus);

router.delete('/buses/:id',
  authorizeRoles('COMPANY_ADMIN', 'SUPER_ADMIN'),
  fleetController.removeBus);

// ── Drivers ────────────────────────────────────────────────────────────
router.post('/drivers',
  authorizeRoles('COMPANY_ADMIN', 'SUPER_ADMIN'),
  fleetController.addDriver);

router.get('/drivers',
  authorizeRoles('COMPANY_ADMIN', 'ADMIN', 'SUPER_ADMIN'),
  fleetController.listDrivers);

router.get('/staff',
  authorizeRoles('COMPANY_ADMIN', 'SUPER_ADMIN'),
  fleetController.listStaff);

router.post('/staff/:id/reset-password',
  authorizeRoles('COMPANY_ADMIN', 'SUPER_ADMIN'),
  fleetController.resetStaffPassword);

router.patch('/staff/:id/status',
  authorizeRoles('COMPANY_ADMIN', 'SUPER_ADMIN'),
  fleetController.updateStaffStatus);

// ── Staff (COMPANY_ADMIN / INSPECTOR onboarding) ───────────────────────
// SUPER_ADMIN can onboard staff for any company.
// COMPANY_ADMIN can onboard staff for their own company only.
router.post('/staff',
  authorizeRoles('COMPANY_ADMIN', 'SUPER_ADMIN'),
  fleetController.addStaff);

export default router;
