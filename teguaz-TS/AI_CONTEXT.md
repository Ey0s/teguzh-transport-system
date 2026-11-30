# Teguzh (ተጓዥ) - AI Coding Assistant Context Map (AI_CONTEXT.md)

Welcome, AI Agent! This file is the primary context mapping file for **Teguzh (ተጓዥ)**, a smart, unified public bus transportation management system for Ethiopia. Read this document in full before performing any coding, analysis, or refactoring. This file represents the absolute truth regarding project guidelines, tech stacks, and development rules.

---

## 🎯 Project Vision
To build a high-performance, single-backend RESTful API serving both a **React Web App** (B2B/Admin operations) and a **React Native Mobile App** (B2C Passengers & Drivers). Teguzh scales public transportation by allowing multiple independent bus companies to run on a centralized platform.

---

## ⚙️ Core Technology Stack
* **Runtime Environment:** Node.js (Active LTS)
* **Backend Framework:** Express.js (v5.x - utilizes ES Modules with `"type": "module"` in `package.json`)
* **Primary Database:** PostgreSQL (Only database, strictly relational)
* **Encryption/Hashing:** `bcryptjs` (pure-JS implementation to avoid native platform compiler dependencies)
* **Authentication:** Stateless JWT Authentication
* **Architectural Blueprint:** Clean Architecture / Layered Service-Repository Pattern

---

## 🏗️ Architectural Decisions & Constraints

### 1. Layers of Separation (Dependency Rule)
We enforce a strict layered architecture. High-level business modules must remain independent of external frameworks:
* **Controllers (`src/controllers/`)**: Thin layers. Responsibilities are limited to parsing inputs (from cookies, headers, URL params, or JSON bodies), validating inputs, calling appropriate business Service methods, and sending uniform HTTP responses. They **must not** query the database or execute business rules directly.
* **Services (`src/services/`)**: Thick layers. Contains 100% of the business logic. Coordinates transactional flows, performs checks, hashes secrets, and processes domain logic. They are framework-agnostic (i.e., they must never import Express `req` or `res` objects).
* **Repositories (`src/repositories/`)**: Data-access layer. Directly communicates with PostgreSQL. Encapsulates raw SQL queries or DB pool client calls. They accept standard JavaScript parameters and return parsed database rows/objects.
* **Models (`src/models/`)**: Defines structural schemas, schemas for data validation, database entity schemas, and TypeScript-equivalent domain shapes.

```
Request ────> Routes ────> Central Validator ────> Controller ────> Service ────> Repository ────> Database
                                                                                                      │
Response <─── Error Middleware <────────── AppError ◀───────────────────┴───────────────┴───────────────┘
```

### 2. General Constraints
* **UUIDv4 Keys:** Every single entity table in the database **must** use a globally unique identifier (UUID) as its Primary Key. Do not use auto-incrementing integers (`serial` or `bigserial`) for primary keys.
* **Explicit Foreign Keys:** Do not bypass database relationships. Maintain physical `FOREIGN KEY` constraints in PostgreSQL with appropriate cascading behavior (`ON DELETE RESTRICT` or `ON DELETE CASCADE`).
* **Audit Fields:** Every database table must track standard audit parameters:
  - `created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP`
  - `updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP` (synced via triggers or application layer)
* **Centralized Validation:** Inbound HTTP body and query data must pass through custom schema validators (Zod or Joi middleware) attached directly to routes. No invalid payload must ever reach a controller.
* **Operational Errors:** Use the centralized `AppError` class. Operational failures (e.g., entity not found, invalid password, route mismatch) must be thrown as custom instances of `AppError`. Standard unhandled exceptions are caught gracefully by the global error middleware.

---

## 📂 Backend Folder Structure (Single Source of Truth)

Every file must be placed in its exact architectural location. Do not pollute directories.

```text
src/
├── config/             # Environment configurations, database pools, and external library setups
├── controllers/        # Thin Express controller handlers
├── routes/             # API routing tables structured by version and domains
├── services/           # Core business logic / domain rules orchestrators
├── repositories/       # High-performance PostgreSQL queries
├── models/             # Schema definitions and database maps
├── middlewares/        # Custom filters (Auth Guard, RBAC, Rate-Limiting, Global Error)
├── validators/         # Input data schemes (Zod or Joi schemas)
├── utils/              # Structural class utilities (AppError, Token Generators, Hashers)
├── helpers/            # Pure, side-effect-free helper functions (Date/Time formatting, String helpers)
├── constants/          # Read-only configurations (HTTP Status Codes, Roles, System settings)
├── docs/               # Rich OpenAPI specs, ER diagrams, and system architecture descriptions
├── app.js              # Express app instantiation and middleware pipeline ordering
└── server.js           # Main app bootstrapping, DB connection pooling, and process error signals
```

---

## 🗄️ Database Table Schema Map

The database includes the following official entities in Version 1.0. Read [04_Database_Design.md](./docs/04_Database_Design.md) for detailed indices and triggers:

1. `users` - Authenticable accounts across all roles.
2. `bus_companies` - Registered multi-tenant transportation providers.
3. `drivers` - Employee profiles linked to `users` and `bus_companies`.
4. `passengers` - Passenger profile records linked to `users`.
5. `buses` - Company fleet buses.
6. `routes` - Transit pathways.
7. `schedules` - Recurring schedule configurations on routes.
8. `trips` - Concrete execution schedules with assigned buses and drivers.
9. `bookings` - Seat reservations made by passengers.
10. `tickets` - Issued tickets containing secure QR-hash codes.
11. `payments` - Ledger tracking transactions (placeholder for V2 gateway integration).
12. `notifications` - In-app messages.
13. `feedback` - Passengers rating trips.
14. `support_requests` - Ticket customer support.
15. `reports` - Analytical export meta files.

---

## ⚡ Developer & AI Rules of Conduct

### 1. Modern ES Modules (ESM)
We strictly write standard ES6 JavaScript. Use:
```javascript
// ✅ GOOD
import express from 'express';
export const userService = { ... };

// ❌ BAD
const express = require('express');
module.exports = { ... };
```

### 2. No Express 5 Wildcard Bug
Express v5.x handles wildcards strictly. Running `app.all('*', ...)` throws a PathError in path-to-regexp parsing. Always handle fallbacks/404s via fallback routing middleware:
```javascript
// ✅ GOOD
app.use((req, res, next) => {
  next(new AppError(`Can't find ${req.originalUrl} on this server!`, 404));
});
```

### 3. Database Integrity & Transactions
Whenever executing dual-write actions or booking reserves, **always** perform SQL transactions using database pool client transactions. Services must invoke the repository within a transaction block if a booking depends on seat-count confirmation, ensuring complete rollback in case of downstream ticketing errors.

### 4. Git Commits and Branch Standard
* Core branch: `main`
* Working branch: `feature/backend-foundation` (or standard `feature/feature-name`)
* Use **Conventional Commits** (`feat:`, `fix:`, `refactor:`, `docs:`, `test:`). Commit logical components separately.

---



*Note for AI coding assistants:* Prioritize modular, clean code that utilizes strict parameterization. Keep files cleanly separated by folder structures.
