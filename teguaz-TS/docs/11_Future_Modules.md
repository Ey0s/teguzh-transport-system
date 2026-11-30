# 11. Future Extension Blueprints - Teguzh (ተጓዥ)

To deliver high-velocity MVP software without creating technical debt, Teguzh is built using a strict plug-in architecture. This document explains how future production modules (AI, payments, GPS tracking, real-time push events) will integrate seamlessly into Version 1 contracts without rewriting the core layers.

---

## 💳 1. Payment Gateway Extensions (Telebirr, CBE Birr) & Financial Settlements

Direct digital payment via **Chapa** is implemented in Teguzh, featuring checkout redirection, cryptographic webhook callbacks, verification reconciliation, and an automated refund engine with worker leases. Future phases expand payment provider coverage and financial settlements:

### Implemented State
* **Chapa Payment Engine:** Checkout session initialization, secure callback verification, transaction reconciliation worker, and automated refund recovery state machine.
* **Audit & Idempotency:** Full ledger transaction records, payment exception recovery, and tamper-resistant audit logs.

### Future Extension Blueprint
* **Multi-Gateway Adapter:** Abstract payment interface supporting pluggable gateways (`TelebirrPaymentService`, `CbeBirrPaymentService`) alongside `ChapaPaymentService`.
* **Company Settlements & Commissions:** Automated deduction of platform platform service fees, company settlement cycles, and automated payouts to bus operators.

```mermaid
graph LR
    BookingService[bookingService] -->|routes to| PaymentRouter["Payment Gateway Router"]
    PaymentRouter -->|active| ChapaService["Chapa Gateway (Implemented)"]
    PaymentRouter -->|extension| TelebirrService["Telebirr Service (Roadmap)"]
    PaymentRouter -->|extension| CbeBirrService["CBE Birr Service (Roadmap)"]
```

---

## 🛰️ 2. Real-Time GPS Tracking & Live Locations

Version 1 includes `current_latitude` and `current_longitude` placeholder fields in the `trips` table. In Version 2, we will enable live route tracking:

### Extension Blueprint
* **Decoupled GPS Logging:** We will create a high-frequency, write-optimized table called `gps_logs` (or use a timeseries DB like TimescaleDB if scale demands).
* **Ingress API:** Drivers’ React Native mobile apps will post telemetry data to a lightweight, dedicated endpoint: `POST /api/v1/trips/:id/telemetry`.
* **Database Isolate:** Telemetry updates will write to `gps_logs` and cache the absolute latest coordinate directly inside the `trips` table for quick passenger UI queries. The main business logic of booking or scheduling remains completely unaffected.

---

## 🤖 3. AI Predictive Engines (ETA & Demand Forecasting)

Future versions will include machine learning engines for predicting real-time bus Estimated Time of Arrival (ETA) and forecasting passenger demand peaks:

### Extension Blueprint
* **Feature Store Pipeline:** The existing clean schema structures (`trips`, `bookings`, `routes`, `schedules`) represent high-quality, normalized datasets. The AI engine can read directly from these tables to train models.
* **ETA Inference Service:** When a passenger requests a trip status, the `tripService` will call the AI forecasting microservice or a packaged Python inference script, passing input variables (such as distance, current GPS log, time of day, and weather metrics) to return a dynamically computed ETA:
  ```javascript
  const estimatedETA = await aiEngineService.predictETA({ tripId, currentCoordinate });
  ```
* **Demand Forecasting:** The ML scheduler will analyze past booking trends from the `bookings` table to forecast upcoming demand surges (e.g., peak holiday seasons like Ethiopian New Year or Meskel), allowing bus companies to adjust schedules dynamically.

---

## 🔔 4. Live Notifications (Socket.IO & Firebase FCM)

To notify passengers of delays, completions, or ticket confirmations in real-time without polling the database:

### Extension Blueprint
* **Publisher-Subscriber (Pub/Sub) Pattern:** We will implement an internal event emitter (or Redis Pub/Sub if scaled across multiple server instances) inside the services layer.
* **Decoupled Push Trigger:** When a trip status changes to `'DELAYED'` or `'CANCELLED'` inside `tripService.updateStatus`, the service will publish an event:
  ```javascript
  eventEmitter.emit('trip.status_changed', { tripId, status: 'DELAYED' });
  ```
* **Notification Handlers:** Dedicated, separate listeners (e.g., `socketIoListener`, `firebasePushListener`) will subscribe to these events and send the real-time websocket packet or push notification payload to the passenger's mobile app. This completely isolates the trip status update logic from the communication mechanism.
