import { ticketService } from '../services/ticketService.js';
import { AppError } from '../utils/AppError.js';
import { assertCompanyAccess } from '../utils/tenantAccess.js';

export const ticketController = {
  /**
   * Fetches single ticket profile.
   */
  async getTicket(req, res, next) {
    try {
      const ticketId = req.params.id;
      const ticket = await ticketService.getTicketDetails(ticketId);

      // Simple Ownership guard: Passenger can only view their own ticket
      if (req.user.role === 'PASSENGER' && ticket.passenger_user_id !== req.user.id) {
        throw new AppError('Forbidden: You are not authorized to view this boarding ticket.', 403);
      }
      if (req.user.role === 'COMPANY_ADMIN' || req.user.role === 'INSPECTOR') {
        assertCompanyAccess(ticket.company_id, req.user, 'ticket');
      }

      res.status(200).json({
        status: 'success',
        data: { ticket }
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Lists history of boarding tickets issued to current passenger.
   */
  async getMyTickets(req, res, next) {
    try {
      const tickets = await ticketService.getPassengerTicketHistory(req.user.id);

      res.status(200).json({
        status: 'success',
        results: tickets.length,
        data: { tickets }
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Boarding Gate Ticket Scan Verification.
   * Consumes ticket (sets status to 'USED') on successful scan.
   */
  async verifyTicket(req, res, next) {
    try {
      const { qr_code } = req.body;

      if (!qr_code) {
        throw new AppError('Validation failed: qr_code is a required payload field.', 400);
      }

      const result = await ticketService.verifyAndConsumeTicket(qr_code, req.user);

      res.status(200).json({
        status: 'success',
        message: result.message,
        data: { ticket: result.ticket }
      });
    } catch (error) {
      next(error);
    }
  }
};
