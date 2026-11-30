import express from 'express';
import { tripController } from '../controllers/tripController.js';
import { authenticateToken, optionalAuthenticateToken } from '../middlewares/authMiddleware.js';
import { authorizeRoles } from '../middlewares/roleMiddleware.js';
import { validate, schemas } from '../validators/index.js';

const router = express.Router();

// Protected operations feed — company admins are tenant-scoped by the service.
router.get('/operations', authenticateToken, authorizeRoles('COMPANY_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'DRIVER', 'INSPECTOR'), tripController.operations);

// Role-scoped trackable trips (SUPER_ADMIN sees all, COMPANY_ADMIN sees company buses, PASSENGER sees booked trips)
router.get('/tracking/active', authenticateToken, tripController.getTrackableTrips);
router.get('/:id/manifest',
  authenticateToken,
  authorizeRoles('INSPECTOR', 'DRIVER', 'COMPANY_ADMIN', 'ADMIN', 'SUPER_ADMIN'),
  tripController.manifest);

// Public — passengers can search trips without authentication
router.get('/',   tripController.search);
router.get('/:id/seats', tripController.seatMap);

// Live trip tracking — protected by role and booking ownership
router.get('/:id/tracking', authenticateToken, tripController.tracking);
router.get('/:id', optionalAuthenticateToken, tripController.getDetails);

// Dispatch a trip (Company Admin only)
router.post('/',
  authenticateToken,
  authorizeRoles('COMPANY_ADMIN'),
  validate(schemas.trip.dispatch),
  tripController.dispatch);

// Update trip telemetry / status
router.patch('/:id/metrics',
  authenticateToken,
  authorizeRoles('DRIVER', 'COMPANY_ADMIN', 'ADMIN', 'SUPER_ADMIN'),
  validate(schemas.trip.metrics),
  tripController.updateMetrics);

export default router;
