# 07. Project Roadmap & Lifecycle - Teguzh (ተጓዥ)

To guarantee high structural quality, prevent scope-creep, and achieve a robust system, the development of the Teguzh backend is divided into 7 sequential phases with strict milestone gates.

---

## 🗺️ High-Level Project Roadmap Diagram

```mermaid
gantt
    title Teguzh Backend Roadmap
    dateFormat  YYYY-MM-DD
    section MVP Core (Version 1.0)
    Phase 1: Project Setup & Base Architecture       :active, p1, 2026-07-01, 7d
    Phase 2: Database Setup & Repository Base        :active, p2, after p1, 10d
    Phase 3: Auth & RBAC Identity Guarding           :p3, after p2, 10d
    Phase 4: Company & Fleet Logistics               :p4, after p3, 14d
    Phase 5: Route, Schedule, & Trip Engine          :p5, after p4, 14d
    Phase 6: Bookings, Ticket Issuance & Scan        :p6, after p5, 14d
    Phase 7: End-to-End Testing & API Specs          :p7, after p6, 7d
```

---

## 📁 Deep Phase-by-Phase Execution Plan

### Phase 1: Project Setup & Base Architecture (COMPLETE)
* **Goal:** Create a solid, standardized foundation.
* **Deliverables:**
  * Clean, modular ES-Modules package environment (`package.json`, `.gitignore`).
  * Fail-fast configuration validator (`src/config/env.js`).
  * Custom operational errors architecture (`src/utils/AppError.js`).
  * Express server bootstrapping with correct global handling and CORS (`src/app.js`, `src/server.js`).
  * Baseline ping test routes (`/api/v1/health`).

### Phase 2: Database Setup & Repository Base (COMPLETE)
* **Goal:** Standardize database connection pools and write physical table migration scripts.
* **Deliverables:**
  * Configure PostgreSQL connection pooling using `pg-pool` with correct timeout, SSL (for production), and idle rules.
  * Establish initial SQL schemas matching our definitions (UUID primary keys, audit fields, indexes).
  * Design seed scripts to initialize base lookup profiles (e.g., base Super Admin, sample companies).
  * Create base query helper scripts to facilitate transactions.

### Phase 3: Auth & RBAC Identity Guarding (COMPLETE)
* **Goal:** Implement secure user management, password hashing, and token-based guarding.
* **Deliverables:**
  * User registration and login services using standard JWTs.
  * Hashing algorithms (`bcryptjs`) integrated inside service flows.
  * Token-decoding middleware (`authMiddleware.js`) which parses headers.
  * Declared role checks middleware (`roleMiddleware.js`) protecting routing endpoints.

### Phase 4: Company & Fleet Logistics (COMPLETE)
* **Goal:** Configure tenant (Company) boundaries and asset inventories.
* **Deliverables:**
  * Company CRUD endpoints (onboarding restricted to Super Admin).
  * Fleet register (`buses`) including capacity controls, plate validations, and status filters.
  * Employee links (`drivers` associated with company and user records).

### Phase 5: Route, Schedule, & Trip Engine (COMPLETE)
* **Goal:** Implement transit coordination models.
* **Deliverables:**
  * Geographic route registries (Admin/Super Admin only).
  * Recurring weekly schedule template parameters.
  * Trip orchestrations service: Dynamically instantiating daily trips from schedules, assigning a certified free driver and available bus.

### Phase 6: Bookings, Ticket Issuance & Scan (COMPLETE)
* **Goal:** Build the core passenger transaction pipeline.
* **Deliverables:**
  * Double-booking prevention: Enforcing database lock-outs and transaction boundaries.
  * Bookings workflow (Transitions from `PENDING` to `CONFIRMED` to `CANCELLED`).
  * Auto Ticket generation containing unique codes and secure QR verification hashes.
  * Scan verification endpoints for inspectors scanning QR tickets.

---

## 🚦 Phase Transition Requirements (Milestone Gates)

To prevent code degradation, we do not advance to subsequent phases unless the current phase complies with the following strict QA gates:

1. **Compilation Check:** Code runs cleanly with zero lint or runtime syntax errors.
2. **Schema Integrity:** Any schema edits must be accompanied by a physical database migration file. No manual, untracked changes allowed in any shared database environments.
3. **No Direct Queries:** Under no circumstances should raw SQL or client runs be placed inside Controllers or Services. Database queries belong exclusively in Repositories.
4. **Validation Coverage:** Every newly introduced write endpoint (`POST`, `PUT`, `PATCH`) must contain a dedicated, Joi/Zod input validation middleware in its route.
