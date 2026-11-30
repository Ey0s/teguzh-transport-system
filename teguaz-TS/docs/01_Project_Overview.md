# 01. Project Overview - Teguzh (ተጓዥ)

Teguzh (ተጓዥ) is a smart, centralized public bus transportation management system designed to consolidate, organize, and optimize public bus transit operations in Ethiopia.

---

## 🎯 The Vision
Our vision is to build a modern, high-quality, centralized public transportation ecosystem. Instead of hundreds of independent bus companies operating in silos (leading to booking confusion, route congestion, and manual ticketing fraud), Teguzh connects bus operators into a single, cohesive platform. 

Passengers can search, compare, book, and verify tickets for multiple bus companies from a single mobile or web interface, while company staff and system administrators gain unparalleled command-and-control over fleet operations.

---

## 🛑 The Core Problem Statement

Public bus transit in developing nations (particularly across inter-city transport in Ethiopia) faces severe operational friction:
1. **Siloed Operators:** Each bus company operates with independent, highly manual workflows. There is no unified system to compare route schedules, departure times, or pricing.
2. **Manual Ticketing & Fraud:** Paper tickets are easily falsified, stolen, or double-booked. Hand-written ledgers lead to revenue leaks for operators.
3. **Inefficient Station Operations:** Passengers must physically go to crowded regional bus stations (like Merkato/Lamberet in Addis Ababa) hours or days in advance just to check if a seat is available.
4. **No Real-Time Coordination:** If a bus breaks down or is delayed, passengers, drivers, and inspectors have no communication channel to check status or adjust connections.

---

## 💡 The Solution: Centralized Transit Hub
Teguzh resolves these issues by delivering a **Unified Multi-Tenant System**:

```
                  +--------------------------------------------+
                  |              Teguzh Backend                |
                  |     (Multi-Tenant REST API & Database)     |
                  +--------------------------------------------+
                    /                  |                     \
                   /                   |                      \
                  v                    v                       v
     +------------------+    +-------------------+    +------------------+
     |   Bus Company A  |    |   Bus Company B   |    |   Bus Company C  |
     | (Tenant Account) |    | (Tenant Account)  |    | (Tenant Account) |
     +------------------+    +-------------------+    +------------------+
```

* **Central Core:** A single database and backend API that partitions data per "Bus Company" (tenant), while providing a unified inventory for passengers.
* **Unified Passenger Access:** One web application and one mobile application for searching, booking, and ticket management across all companies.
* **Digital Verification:** Generation of encrypted tickets linked to cryptographically signed QR codes, allowing on-station ticket scanning.

---

## 🏁 System Boundaries: Version 1 (MVP) Scope

To achieve rapid, high-quality delivery, the project is structured in phases. We strictly focus on core logistical integrity in Version 1.

### 📦 Included in Version 1 (MVP)
The following modules represent the core pillars of Version 1:
* **Identity & Security:** Standard registration, login, JWT issuance, and Role-Based Access Control (RBAC).
* **Company Profiles:** Directory of registered bus operators, operating licenses, contact data, and statuses.
* **Fleet Management:** Bus profiles, capacities, plate configurations, and active operational statuses.
* **Staff Records:** Mapping drivers and station inspectors to specific bus companies.
* **Routes & Schedules:** Complete definitions of origins, destinations, pricing matrices, and recurring weekly schedules.
* **Trips Orchestration:** Generating individual daily trips based on schedules, assigning a specific physical bus and certified driver.
* **Seat Bookings:** Passenger reservation logs, automatic seat allocations, and status transitions.
* **Ticket Issuance:** Generating standard travel tickets containing highly secure QR-code verification hashes.

### 🚫 Explicitly Excluded from Version 1 (Deferred to V2)
The backend is designed to support the subsequent modules seamlessly, but they will not be written in MVP:
* **AI Engine:** No machine-learning-driven ETA predictions or demand-forecasting algorithms.
* **Payment Gateways:** Standard reservation bookings will be simulated as mock payments or manual administrative approvals. No real API calls to Chapa, Telebirr, or CBE Birr.
* **GPS Tracking:** Real-time location logging and live geo-tracking are mocked; no real external Map APIs (like Google Maps or Mapbox) are integrated.
* **Live Notifications:** Socket.IO websockets or push services (like Firebase FCM) are deferred. In-app notification queues will be handled via standard polling tables.
* **Rich Analytics:** No deep graphical reporting widgets or real-time analytics dashboards.

---

## 🚀 Impact & Future Growth
By establishing a robust, Clean-Architecture-compliant backend today, Teguzh will easily scale. When the payments gateway is integrated in Phase 2, or the AI ETA module in Phase 3, they will consume the structured PostgreSQL data cleanly, securing our place as a leading-edge transportation system.
