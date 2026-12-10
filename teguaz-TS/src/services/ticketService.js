import crypto from 'crypto';
import { ticketRepository } from '../repositories/ticketRepository.js';
import { AppError } from '../utils/AppError.js';
import { transaction } from '../config/db.js';
import { assertCompanyAccess } from '../utils/tenantAccess.js';

export const ticketService = {
  /** Generates a unique ticket number and cryptographic QR hash. */
  generateTicketData() {
    const year = new Date().getFullYear();
    const randomPart = crypto.randomBytes(4).toString('hex').toUpperCase();
    const ticketNumber = `TG-${year}-${randomPart}`;
    const qrCodeHash = crypto.randomBytes(32).toString('hex');
    return { ticketNumber, qrCodeHash };
  },

  /** Issues a boarding ticket following confirmed payment. Runs inside the caller's transaction. */
  async issueTicket({ booking_id }, client) {
    const { ticketNumber, qrCodeHash } = this.generateTicketData();
    return ticketRepository.create({
      booking_id,
      ticket_number: ticketNumber,
      qr_code: qrCodeHash,
      status: 'ACTIVE',
    }, client);
  },

  /** Retrieves a ticket by ID with full join details. */
  async getTicketDetails(id) {
    const ticket = await ticketRepository.findById(id);
    if (!ticket) throw new AppError('Ticket not found.', 404);
    return ticket;
  },

  /**
   * Verifies and consumes a boarding ticket (QR scan).
   * Inspector isolation: an INSPECTOR can only verify tickets that belong to trips
   * operated by their own company (company_id on their user record).
   * Wrapped in a transaction to prevent double-scan race conditions.
   */
  async verifyAndConsumeTicket(qrCode, requesterUser) {
    return transaction(async (client) => {
      // Lock the row for the duration of this transaction
      const ticket = await ticketRepository.findByQrCode(qrCode, client, true);
      if (!ticket) throw new AppError('Invalid boarding credential! Ticket does not exist.', 404);

      // Inspectors may only scan tickets for trips assigned to them.
      if (requesterUser.role === 'INSPECTOR') {
        if (ticket.inspector_id !== requesterUser.id) {
          throw new AppError('Forbidden: You can only verify tickets for your assigned trips.', 403);
        }
      }
      if (requesterUser.role === 'COMPANY_ADMIN') assertCompanyAccess(ticket.company_id, requesterUser, 'ticket');

      if (ticket.status === 'USED') {
        throw new AppError('Ticket already used. This boarding pass cannot be scanned again.', 410);
      }
      if (ticket.status === 'CANCELLED') {
        throw new AppError('Ticket verification failed: This ticket has been cancelled.', 400);
      }
      if (ticket.status === 'EXPIRED') {
        throw new AppError('Ticket verification failed: This ticket has expired.', 400);
      }

      // Mark ticket USED with timestamp inside the same transaction
      const updatedTicket = await ticketRepository.markUsed(ticket.id, client);
      if (!updatedTicket) throw new AppError('Ticket was already consumed by another boarding scan.', 410);

      return {
        message: 'Boarding verified successfully. Welcome aboard!',
        ticket: {
          id:               updatedTicket.id,
          ticket_number:    updatedTicket.ticket_number,
          status:           updatedTicket.status,
          used_at:          updatedTicket.used_at,
          passenger_name:   ticket.passenger_name,
          seat_number:      ticket.seat_number,
          boarding_city:    ticket.boarding_city,
          origin:           ticket.origin,
          destination:      ticket.destination,
          departure_time:   ticket.departure_time,
          trip_date:        ticket.trip_date,
          company_name:     ticket.company_name,
        },
      };
    });
  },

  /** Retrieves ticket history for a passenger. */
  async getPassengerTicketHistory(userId) {
    return ticketRepository.findByPassengerUserId(userId);
  },
};
