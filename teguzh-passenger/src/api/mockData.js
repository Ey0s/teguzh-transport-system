/**
 * Mock data for offline preview when backend is not running.
 * Structured to mirror the actual API responses.
 */

export const mockTrips = [
  {
    id: 'trip-001',
    schedule: {
      id: 'sched-001',
      route: { id: 'route-001', origin: 'Addis Ababa', destination: 'Hawassa', distance: 275, estimated_duration: 270 },
      departure_time: '06:00:00',
      arrival_time: '10:30:00',
      price: 450.00,
    },
    bus: { id: 'bus-001', plate_number: 'AA-3-01234', bus_type: 'LUXURY_COACH', capacity: 49, company: { company_name: 'Selam Bus', logo: null } },
    driver: { id: 'driver-001', full_name: 'Abebe Kebede' },
    trip_status: 'SCHEDULED',
    departure_date: '2026-10-20',
    available_seats: 32,
  },
  {
    id: 'trip-002',
    schedule: {
      id: 'sched-002',
      route: { id: 'route-001', origin: 'Addis Ababa', destination: 'Hawassa', distance: 275, estimated_duration: 300 },
      departure_time: '08:30:00',
      arrival_time: '13:30:00',
      price: 350.00,
    },
    bus: { id: 'bus-002', plate_number: 'AA-2-05678', bus_type: 'STANDARD_MINIBUS', capacity: 30, company: { company_name: 'Sky Bus', logo: null } },
    driver: { id: 'driver-002', full_name: 'Dawit Tesfaye' },
    trip_status: 'SCHEDULED',
    departure_date: '2026-10-20',
    available_seats: 18,
  },
  {
    id: 'trip-003',
    schedule: {
      id: 'sched-003',
      route: { id: 'route-002', origin: 'Addis Ababa', destination: 'Bahir Dar', distance: 510, estimated_duration: 540 },
      departure_time: '05:00:00',
      arrival_time: '14:00:00',
      price: 750.00,
    },
    bus: { id: 'bus-003', plate_number: 'AA-3-09876', bus_type: 'LUXURY_COACH', capacity: 49, company: { company_name: 'Golden Bus', logo: null } },
    driver: { id: 'driver-003', full_name: 'Solomon Haile' },
    trip_status: 'SCHEDULED',
    departure_date: '2026-10-20',
    available_seats: 12,
  },
  {
    id: 'trip-004',
    schedule: {
      id: 'sched-004',
      route: { id: 'route-003', origin: 'Addis Ababa', destination: 'Dire Dawa', distance: 453, estimated_duration: 480 },
      departure_time: '06:30:00',
      arrival_time: '14:30:00',
      price: 680.00,
    },
    bus: { id: 'bus-004', plate_number: 'AA-3-11111', bus_type: 'LUXURY_COACH', capacity: 49, company: { company_name: 'Selam Bus', logo: null } },
    driver: { id: 'driver-004', full_name: 'Yonas Mekonnen' },
    trip_status: 'SCHEDULED',
    departure_date: '2026-10-20',
    available_seats: 40,
  },
  {
    id: 'trip-005',
    schedule: {
      id: 'sched-005',
      route: { id: 'route-004', origin: 'Addis Ababa', destination: 'Gondar', distance: 748, estimated_duration: 720 },
      departure_time: '04:30:00',
      arrival_time: '16:30:00',
      price: 950.00,
    },
    bus: { id: 'bus-005', plate_number: 'AA-3-22222', bus_type: 'LUXURY_COACH', capacity: 49, company: { company_name: 'Ethio Bus', logo: null } },
    driver: { id: 'driver-005', full_name: 'Getachew Hailu' },
    trip_status: 'EN_ROUTE',
    departure_date: '2026-10-16',
    available_seats: 5,
  },
];

export const mockSeatMap = {
  capacity: 49,
  layout: '2-2', // 2 seats on each side
  rows: 12,
  seats: Array.from({ length: 49 }, (_, i) => ({
    number: i + 1,
    status: [3, 7, 11, 15, 22, 28, 33, 41, 45].includes(i + 1) ? 'OCCUPIED' : 
            [5, 19, 36].includes(i + 1) ? 'RESERVED' : 'AVAILABLE',
  })),
};

export const mockBookings = [
  {
    id: 'booking-001',
    trip: mockTrips[0],
    seat_number: 12,
    booking_status: 'CONFIRMED',
    booking_date: '2026-10-14T10:30:00Z',
    total_price: 450.00,
    reference: 'TG-2026-A7X9',
    ticket: { id: 'ticket-001', ticket_number: 'TG-2026-X839A', qr_code: 'mock-qr-hash-001', status: 'ACTIVE' },
    payment: { payment_method: 'CHAPA', payment_status: 'COMPLETED', amount: 450.00 },
  },
  {
    id: 'booking-002',
    trip: mockTrips[2],
    seat_number: 8,
    booking_status: 'PENDING',
    booking_date: '2026-10-15T14:20:00Z',
    total_price: 750.00,
    reference: 'TG-2026-B3K2',
    ticket: null,
    payment: { payment_method: 'TELEBIRR', payment_status: 'PENDING', amount: 750.00 },
  },
  {
    id: 'booking-003',
    trip: { ...mockTrips[1], trip_status: 'COMPLETED', departure_date: '2026-10-10' },
    seat_number: 14,
    booking_status: 'CONFIRMED',
    booking_date: '2026-10-08T09:00:00Z',
    total_price: 350.00,
    reference: 'TG-2026-C1M5',
    ticket: { id: 'ticket-003', ticket_number: 'TG-2026-Y442B', qr_code: 'mock-qr-hash-003', status: 'USED' },
    payment: { payment_method: 'CASH', payment_status: 'COMPLETED', amount: 350.00 },
  },
];

export const mockTickets = [
  {
    id: 'ticket-001',
    ticket_number: 'TG-2026-X839A',
    qr_code: 'eyJib29raW5nIjoiYm9va2luZy0wMDEiLCJzZWF0IjoxMn0=',
    status: 'ACTIVE',
    issued_at: '2026-10-14T10:35:00Z',
    booking: mockBookings[0],
  },
  {
    id: 'ticket-003',
    ticket_number: 'TG-2026-Y442B',
    qr_code: 'eyJib29raW5nIjoiYm9va2luZy0wMDMiLCJzZWF0IjoxNH0=',
    status: 'USED',
    issued_at: '2026-10-08T09:05:00Z',
    booking: mockBookings[2],
  },
];

export const mockNotifications = [
  {
    id: 'notif-001',
    title: 'Booking Confirmed',
    message: 'Your booking TG-2026-A7X9 for Addis Ababa → Hawassa on Oct 20 has been confirmed.',
    type: 'TICKET',
    is_read: false,
    created_at: '2026-10-14T10:35:00Z',
  },
  {
    id: 'notif-002',
    title: 'Payment Successful',
    message: 'Your payment of 450 ETB via Chapa has been processed successfully.',
    type: 'SYSTEM',
    is_read: false,
    created_at: '2026-10-14T10:34:00Z',
  },
  {
    id: 'notif-003',
    title: 'Trip Reminder',
    message: 'Your trip to Hawassa departs in 3 days! Don\'t forget your ticket.',
    type: 'ALERT',
    is_read: true,
    created_at: '2026-10-13T08:00:00Z',
  },
  {
    id: 'notif-004',
    title: 'Special Offer! 🎉',
    message: 'Get 20% off on all Bahir Dar routes this weekend. Book now!',
    type: 'PROMO',
    is_read: true,
    created_at: '2026-10-12T10:00:00Z',
  },
  {
    id: 'notif-005',
    title: 'Trip Completed',
    message: 'Your trip to Hawassa on Oct 10 has been completed. Rate your experience!',
    type: 'ALERT',
    is_read: true,
    created_at: '2026-10-10T17:00:00Z',
  },
];

export const mockSupportRequests = [
  {
    id: 'support-001',
    subject: 'Lost bag on bus AA-2-05678',
    description: 'I left a black backpack under seat 14 on the Oct 10 trip to Hawassa.',
    status: 'IN_PROGRESS',
    created_at: '2026-10-11T09:00:00Z',
    resolved_at: null,
  },
  {
    id: 'support-002',
    subject: 'Refund for cancelled trip',
    description: 'My trip on Oct 5 was cancelled by the company. I need a refund for 680 ETB.',
    status: 'RESOLVED',
    created_at: '2026-10-06T11:00:00Z',
    resolved_at: '2026-10-08T14:00:00Z',
  },
];

export const mockTracking = {
  trip_id: 'trip-005',
  trip_status: 'EN_ROUTE',
  current_latitude: 8.5,
  current_longitude: 38.2,
  actual_departure: '2026-10-16T04:45:00Z',
  estimated_arrival: '2026-10-16T16:45:00Z',
  route: { origin: 'Addis Ababa', destination: 'Gondar' },
};

export const mockUser = {
  id: 'user-001',
  full_name: 'Meron Tadesse',
  email: 'meron@example.com',
  phone: '+251911223344',
  role: 'PASSENGER',
  status: 'ACTIVE',
  profile_image: null,
  created_at: '2026-06-15T08:00:00Z',
};

export const popularRoutes = [
  { origin: 'Addis Ababa', destination: 'Hawassa', distance: 275, price: 350, duration: 240 },
  { origin: 'Addis Ababa', destination: 'Bahir Dar', distance: 510, price: 650, duration: 540 },
  { origin: 'Addis Ababa', destination: 'Dire Dawa', distance: 453, price: 580, duration: 480 },
  { origin: 'Addis Ababa', destination: 'Gondar', distance: 748, price: 850, duration: 720 },
  { origin: 'Addis Ababa', destination: 'Mekelle', distance: 780, price: 900, duration: 780 },
  { origin: 'Addis Ababa', destination: 'Jimma', distance: 352, price: 420, duration: 300 },
];
