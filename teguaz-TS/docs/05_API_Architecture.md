# 05. API Architecture - Teguzh (ተጓዥ)

Teguzh exposes its backend capabilities via a unified, high-performance **RESTful Web API**. This document defines the protocol standards, conventions, standard responses, and endpoint layouts that all developers must comply with.

---

## 📜 REST API Core Conventions

To ensure the API is predictable and clean for both the React Web App and React Native Mobile App, we enforce strict conventions:

1. **Stateless Communication:** No server-side session memory is stored. Every request must be fully independent and authenticate cryptographically using a JWT token in the `Authorization: Bearer <TOKEN>` header.
2. **Resource-Oriented URLs:** Use pluralized nouns representing domain entities.
   * `GET /api/v1/buses` (Retrieve list of buses)
   * `POST /api/v1/buses` (Register a bus)
3. **HTTP Methods Consistency:**
   * `GET`: Fetch resources. Safe and idempotent.
   * `POST`: Create a new resource. Non-idempotent.
   * `PUT`: Overwrite an entire existing resource.
   * `PATCH`: Perform a partial delta update on a resource.
   * `DELETE`: Deactivate or remove a resource.

---

## 📤 Standard API Responses Format

To prevent clients from writing custom adapters for different endpoints, we enforce a strict, uniform JSON output envelope:

### 1. Success Response Envelope
Returned for any successful HTTP `2xx` statuses:
```json
{
  "status": "success",
  "results": 12, // Only returned for array lists (useful for quick UI counters)
  "data": {
    "buses": [
      {
        "id": "e932b719-798b-4b2a-bf39-4cb34fb3f9bc",
        "plate_number": "AA-3-B45922",
        "capacity": 49,
        "status": "ACTIVE"
      }
    ]
  }
}
```

### 2. Error Response Envelope (Production)
Returned for any client (`4xx`) or server (`5xx`) errors:
```json
{
  "status": "fail", // 'fail' for 4xx operational errors, 'error' for 5xx system errors
  "message": "Resource with the specified ID could not be found."
}
```

---

## 📊 Global Query Capabilities: Pagination, Filtering, & Sorting

All endpoints fetching arrays (e.g., `GET /api/v1/trips`) must implement standard centralized filters, paginators, and sort runners built directly into our Repositories:

### 1. Unified Pagination
We use standard limit-offset pagination.
* **Query Parameters:** `page` (1-indexed) and `limit` (results per page).
* **Defaults:** `page=1`, `limit=20`.
* **Example:** `GET /api/v1/trips?page=2&limit=10` (Fetches records 11 through 20).

### 2. Sorting
Enables custom column ordering.
* **Query Parameter:** `sort`.
* **Format:** Comma-separated fields. Prefix field names with `-` for descending order.
* **Example:** `GET /api/v1/trips?sort=price,-actual_departure` (Sort by price ascending, then departure time descending).

### 3. Dynamic Filtering
Enables clients to filter data arrays dynamically.
* **Format:** Query fields matching schema keys directly.
* **Example:** `GET /api/v1/trips?trip_status=SCHEDULED&origin=Addis%20Ababa`

---

## 🚦 REST API Endpoints Map (Version 1.0 MVP)

Below are the official core endpoints for our system:

### 🔑 Authentication Module
* `POST /api/v1/auth/signup` - Register a new user (default role: `PASSENGER`).
* `POST /api/v1/auth/login` - Verify credentials and obtain JWT.
* `GET /api/v1/auth/me` - Retrieve the current authenticated user's profile.

### 🏢 Bus Companies Module
* `GET /api/v1/companies` - Search & filter registered companies.
* `POST /api/v1/companies` - Register a new bus company (Tenant initialization).
* `PATCH /api/v1/companies/:id/status` - Approve or suspend a company (Super Admin only).

### 🚌 Fleet & Staff Module
* `GET /api/v1/companies/:companyId/buses` - List all buses in a company's fleet.
* `POST /api/v1/companies/:companyId/buses` - Add a new bus.
* `GET /api/v1/companies/:companyId/drivers` - List drivers employed by the company.
* `POST /api/v1/companies/:companyId/drivers` - Associate a user with a driver profile.

### 🗺️ Routes & Schedules Module
* `GET /api/v1/routes` - View all active route maps.
* `POST /api/v1/routes` - Define a new route (Super Admin / Admin).
* `GET /api/v1/routes/:routeId/schedules` - View times and standard prices for a route.
* `POST /api/v1/routes/:routeId/schedules` - Define a recurring schedule template.

### 🗺️ Trip Orchestration Module
* `GET /api/v1/trips` - Passenger search catalog: Filter by origin, destination, and status.
* `POST /api/v1/trips` - Create a specific daily trip from a schedule, assigning driver & bus.
* `PATCH /api/v1/trips/:id/status` - Update trip status (`EN_ROUTE`, `COMPLETED`, `CANCELLED`).

### 🎟️ Bookings & Ticket Verification Module
* `POST /api/v1/bookings` - Reserve a seat on a trip. Returns a pending booking object.
* `GET /api/v1/bookings/my-bookings` - Retrieve history of logged-in passenger's bookings.
* `GET /api/v1/bookings/:id` - Retrieve individual booking metadata.
* `POST /api/v1/bookings/:id/pay` - Confirms booking, processes simulated ledger payment, and emits a Ticket.
* `POST /api/v1/bookings/:id/cancel` - Cancels an existing reservation (with automatic ticket cancellation and payment refunds).
* `GET /api/v1/tickets/my-tickets` - Lists history of boarding tickets issued to current passenger.
* `GET /api/v1/tickets/:id` - Retrieve specific ticket details.
* `POST /api/v1/tickets/verify` - Scans and verifies a QR-code ticket verification hash (Inspector only).

---

## 🔒 Standardized HTTP Status Codes

We maintain consistent HTTP response codes to communicate operational results:

| Status Code | Label | Usage Scenario |
|---|---|---|
| **`200 OK`** | Success | Standard successful retrieval or update. |
| **`201 Created`** | Success | Resource created successfully (e.g., Signup, Booking). |
| **`400 Bad Request`** | Client Error | Schema validation failed, or business rule violated. |
| **`401 Unauthorized`** | Client Error | Bearer token missing, expired, or invalid. |
| **`403 Forbidden`** | Client Error | User is authenticated but lacks required role access. |
| **`404 Not Found`** | Client Error | Resource with specified ID/path does not exist. |
| **`409 Conflict`** | Client Error | Concurrency violation, e.g., seat already booked. |
| **`500 Internal Error`** | Server Error | Unhandled synchronous exception or DB outage. |
