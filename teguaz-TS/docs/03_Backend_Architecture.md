# 03. Backend Architecture - Teguzh (ተጓዥ)

The Teguzh backend is built strictly on **Clean Architecture Principles** integrated with the **Service-Repository Design Pattern**. This guarantees complete decoupling of business rules from database platforms, framework routers, and client-facing interfaces.

---

## 🏗️ Architectural Core Principles

To ensure this codebase remains maintainable for decades, we implement three core concepts:
1. **The Dependency Rule:** High-level policy (business logic) must never depend on low-level detail (routing frameworks, database engines, physical servers). Dependencies strictly flow inward toward the business core.
2. **Framework Independence:** The core business rules (Services) do not know which routing library (Express, Fastify) or CLI triggers them.
3. **Database Independence:** Business rules are oblivious to whether we store data in PostgreSQL, MongoDB, or raw files. Data retrieval occurs via interface contracts (Repositories).

---

## 🥞 Layered Separation Diagram

The diagram below highlights the structural layers of Teguzh and their operational relationships:

```mermaid
graph TD
    subgraph Layer1 [Layer 1: External Infrastructure]
        Express["Express Router & Middlewares"]
        PGPool["pg Database Pool Driver"]
    end

    subgraph Layer2 [Layer 2: Adapters]
        Controllers["Controllers (req, res parser)"]
        Repositories["Repositories (Raw SQL Builder)"]
    end

    subgraph Layer3 [Layer 3: Pure Application Core]
        Services["Services (Business Orchestration)"]
        Models["Domain Models / Validations"]
    end

    Express -->|calls| Controllers
    Controllers -->|calls| Services
    Services -->|calls| Repositories
    Repositories -->|queries| PGPool

    style Layer3 fill:#f9f,stroke:#333,stroke-width:2px
    style Layer2 fill:#bbf,stroke:#333,stroke-width:1px
    style Layer1 fill:#fff,stroke:#333,stroke-width:1px
```

---

## 📂 Deep Dive Into the Code Layers

### 1. The Controller Layer (`src/controllers/`)
Controllers are the entrance adapters of our server. Their role is strictly focused on HTTP management:
* **Thin Handler Philosophy:** A controller must never contain SQL queries or evaluate business policies (e.g., "Does passenger have enough balance?").
* **Inputs Extraction:** It parses data from headers, session contexts, routing paths, or query lists.
* **Delegation:** It forwards standard JavaScript parameters (not Express objects) to the Service.
* **Formatting:** It wraps output from the Service in a uniform JSON API structure and sets the correct HTTP response code.

### 2. The Service Layer (`src/services/`)
Services contain 100% of the core domain rules of Teguzh. They are the heart of the backend:
* **Framework Agnostic:** A service must never import `express`, nor should its methods accept `req` or `res` arguments. This makes services completely unit-testable in isolation.
* **Business Policies Enforcer:** Validates business invariants (e.g., checks if a driver's license is expired before trip assignment).
* **Transaction Orchestrator:** If an action modifies multiple tables (such as Booking + Ticket + Seat allocation), the Service orchestrates the unit of work inside a SQL Transaction block passed down to Repositories.

### 3. The Repository Layer (`src/repositories/`)
Repositories contain the data access adapters. Every SQL operation is housed here:
* **Database Isolation:** All raw PostgreSQL queries, Knex statements, or pool client runs occur exclusively in Repositories.
* **Abstract SQL Complexity:** Methods like `createBooking(bookingDetails, transactionClient)` hide SQL parameters, table joins, and database specific syntax from the service layer.
* **Return Value standard:** They return pure, clean JavaScript objects/arrays mapped from database rows.

---

## 🛠️ Concrete Layer Communication Example: Ticket Booking

To understand the boundaries, trace how a ticket booking occurs across the files:

1. **`routes/bookingRoutes.js`:**
   ```javascript
   // Route parses HTTP POST, passes to validation middleware, then to controller
   router.post('/bookings', validateBookingSchema, bookingController.createBooking);
   ```
2. **`controllers/bookingController.js`:**
   ```javascript
   // Parses express JSON body, calls service, sends standard response
   export async function createBooking(req, res, next) {
     try {
       const { tripId, seatNumber } = req.body;
       const passengerId = req.user.passengerId; // Hydrated from Auth Middleware

       const bookingResult = await bookingService.bookSeat({ passengerId, tripId, seatNumber });
       
       res.status(201).json({
         status: 'success',
         data: { booking: bookingResult }
       });
     } catch (err) {
       next(err); // Relies on centralized global error middleware
     }
   }
   ```
3. **`services/bookingService.js`:**
   ```javascript
   // Implements business policies and coordinates repositories
   export async function bookSeat({ passengerId, tripId, seatNumber }) {
     // 1. Business Check: Is seat already booked for this trip?
     const existing = await bookingRepository.findBySeat(tripId, seatNumber);
     if (existing) {
       throw new AppError('This seat is already reserved for this trip.', 400);
     }
     
     // 2. Perform actions inside database transaction (data integrity)
     return await dbTransaction(async (txClient) => {
       const booking = await bookingRepository.save({ passengerId, tripId, seatNumber }, txClient);
       const ticket = await ticketService.issueTicket(booking.id, txClient);
       return { ...booking, ticket };
     });
   }
   ```
4. **`repositories/bookingRepository.js`:**
   ```javascript
   // Standard SQL Runner
   export async function findBySeat(tripId, seatNumber, client = dbPool) {
     const sql = `
       SELECT * FROM bookings 
       WHERE trip_id = $1 AND seat_number = $2 AND booking_status != 'CANCELLED'
       LIMIT 1;
     `;
     const { rows } = await client.query(sql, [tripId, seatNumber]);
     return rows[0] || null;
   }
   ```

By upholding these strict layer divisions, we build an exceptionally clean codebase that remains immune to technological drift, and stays readable to any human or AI contributor.
