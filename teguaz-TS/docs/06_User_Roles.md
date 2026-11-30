# 06. User Roles & Permissions Matrix - Teguzh (ተጓዥ)

Teguzh is designed around a secure, centralized **Role-Based Access Control (RBAC)** model. This guarantees that different categories of system users only execute endpoints corresponding to their active logistical boundaries.

---

## 👥 The 6 Core Roles Demystified

### 1. Passenger
* **Who they are:** Standard consumer customers who register to find and book trips.
* **Scope:** Operates entirely from the **React Native Mobile App**.
* **Capabilities:** View routes/trips, book seats, view issued tickets, review trips (Feedback), write support tickets.

### 2. Driver
* **Who they are:** Bus operating crew employed by specific transportation companies.
* **Scope:** Operates from the **React Native Mobile App**.
* **Capabilities:** Read assigned trip agendas, start/stop trips (which triggers status updates), and broadcast mocked real-time locations.

### 3. Inspector
* **Who they are:** Bus station operations staff employed by specific companies.
* **Scope:** Operates from the **React Native Mobile App** (or regional mobile terminals).
* **Capabilities:** View passenger manifests, scan ticket QR codes, verify boarding validity in real time, and create/view their own support requests.

### 4. Company Admin (Bus Company Staff)
* **Who they are:** Administrative staff managing specific bus company logistics.
* **Scope:** Operates strictly on the desktop-focused **React Web Application**.
* **Capabilities:** Manage their own company profile, register buses in their fleet, register/manage company drivers, schedule trips based on templates, and generate company-specific financial/logistical reports.

### 5. Administrator (System Admin)
* **Who they are:** System staff representing the central Teguzh platform.
* **Scope:** Operates on the **React Web Application** admin interface.
* **Capabilities:** Define transit routes, audit schedules, oversee active trips, manage customer support tickets, and review cross-company analytics.

### 6. Super Administrator
* **Who they are:** Central platform owners / database administrators.
* **Scope:** Operates on the **React Web Application** super admin panel.
* **Capabilities:** Complete, unrestricted access. Only role authorized to register/onboard new **Bus Companies** (tenants) and approve their active licenses.

---

## 📊 Fine-Grained Permissions Matrix

The table below catalogs absolute endpoint authorization across roles:

| API Module | Endpoint | Passenger | Driver | Inspector | Company Admin | Admin | Super Admin |
|---|---|:---:|:---:|:---:|:---:|:---:|:---:|
| **Auth** | `POST /auth/signup` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| | `POST /auth/login` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Companies** | `POST /companies` (Register) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| | `PATCH /companies/:id/status` | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| | `PATCH /companies/:id` (Edit profile) | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ |
| **Buses** | `POST /buses` (Register fleet) | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ |
| | `DELETE /buses/:id` | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ |
| **Drivers** | `POST /drivers` (Register staff) | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ |
| **Routes** | `POST /routes` (Define routes) | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ |
| **Schedules** | `POST /schedules` (Schedules) | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ |
| **Trips** | `POST /trips` (Dispatch trip with driver and inspector) | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ |
| | `PATCH /trips/:id/status` | ❌ | ✅ | ❌ | ✅ | ✅ | ✅ |
| **Bookings** | `POST /bookings` (Reserve) | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ |
| | `POST /bookings/:id/confirm` | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ |
| **Tickets** | `POST /tickets/verify` (Scan) | ❌ | ❌ | ✅ | ❌ | ✅ | ✅ |
| **Support** | `POST /support` (Create request) | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ |
| | `GET /support` (View requests) | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ |
| **Reports** | `GET /reports` (Logistics) | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ |

---

## 🔒 Security Middleware Implementation Rule

To enforce this matrix, the backend utilizes declarative role authorization guards loaded inside routing tables:

```javascript
import { authenticateToken } from '../middlewares/authMiddleware.js';
import { authorizeRoles } from '../middlewares/roleMiddleware.js';

// Express routes definition
router.post(
  '/routes',
  authenticateToken,                      // 1. Verifies token cryptographically
  authorizeRoles('ADMIN', 'SUPER_ADMIN'), // 2. Verifies role matches array
  routesController.createRoute
);
```

* **Failed Role Match Protocol:** If a user’s token contains a role not explicitly matching the guard array, the middleware must immediately abort the request pipeline, throwing a standard operational error:
  `throw new AppError('Forbidden: You do not have permissions to access this resource.', 403)`
* **Tenant Isolation check:** In multi-tenant modules (such as `/buses`), the service layer must perform an ownership cross-reference checking if the requesting `Company Admin`'s assigned `company_id` matches the `company_id` of the target bus, preventing lateral company-to-company data leaks.
