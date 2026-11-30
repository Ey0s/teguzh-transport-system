import express from 'express';
import { ticketController } from '../controllers/ticketController.js';
import { authenticateToken } from '../middlewares/authMiddleware.js';
import { authorizeRoles } from '../middlewares/roleMiddleware.js';

const ticketRouter = express.Router();

/**
 * Passenger Ticket history & Inspector scanning endpoints
 */

// List history of boarding credentials issued to current passenger
ticketRouter.get(
  '/my-tickets',
  authenticateToken,
  authorizeRoles('PASSENGER'),
  ticketController.getMyTickets
);

// Get details for a single ticket
ticketRouter.get(
  '/:id',
  authenticateToken,
  authorizeRoles('PASSENGER', 'SUPER_ADMIN', 'ADMIN', 'COMPANY_ADMIN', 'INSPECTOR'),
  ticketController.getTicket
);

// Boarding Gate Ticket Scan Verification (restricted to Inspectors and Admin roles)
ticketRouter.post(
  '/verify',
  authenticateToken,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'COMPANY_ADMIN', 'INSPECTOR'),
  ticketController.verifyTicket
);

export default ticketRouter;
