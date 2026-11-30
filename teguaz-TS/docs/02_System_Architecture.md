# 02. System Architecture - Teguzh (ተጓዥ)

Teguzh utilizes a unified **Client-Server Architecture** where a single centralized backend serves diverse client environments via high-performance RESTful APIs.

---

## 🗺️ High-Level System Architecture

The blueprint below highlights how different clients communicate with the centralized Node.js/PostgreSQL backend, and how future enterprise modules will plug into this setup:

```mermaid
graph TD
    %% Clients
    Web["💻 React Web Application (B2B / Admin)"]
    Mobile["📱 React Native Mobile App (B2C / Passenger & Driver)"]

    %% API Gateway / Backend Core
    subgraph Backend ["Teguzh Central Core (Node.js + Express.js)"]
        Router["Routing & Middleware Layer"]
        Controllers["Controllers Layer (Thin)"]
        Services["Services Layer (Business Logic)"]
        Repos["Repositories Layer (Data Access)"]
        
        Router --> Controllers
        Controllers --> Services
        Services --> Repos
    end

    %% Database
    subgraph DatabaseLayer ["Database Hub"]
        DB[("PostgreSQL Database")]
    end

    %% Future Extensions
    subgraph FutureServices ["Future Plug-in Services (V2+)"]
        GPS["🛰️ GPS Real-Time Logs Service"]
        Payments["💳 Payment Gateways (Chapa, Telebirr)"]
        AI["🤖 AI ETA & Demand Prediction Service"]
        Push["🔔 Socket.IO / FCM Notification Service"]
    end

    %% Interactions
    Web -->|HTTPS / REST API| Router
    Mobile -->|HTTPS / REST API| Router
    Repos -->|SQL / pg pool| DB

    %% Future Integrations (Isolated)
    Services -.->|Interface Contract| GPS
    Services -.->|Interface Contract| Payments
    Services -.->|Interface Contract| AI
    Services -.->|Interface Contract| Push
    GPS -.-> DB
    Payments -.-> DB
    AI -.-> DB
```

---

## 🔄 End-to-End Request-Response Flow

To guarantee high scalability, security, and consistent debugging logs, every inbound request traverses a strict, sequential lifecycle:

```mermaid
sequenceDiagram
    autonumber
    actor Client as Passenger Mobile / Admin Web
    participant Router as Routes & Middleware
    participant Controller as Thin Controller
    participant Service as Business Service
    participant Repo as DB Repository
    database DB as PostgreSQL DB

    Client->>Router: HTTPS REST Request (e.g., POST /bookings)
    
    Note over Router: 1. CORS Validation<br/>2. JWT Auth Check (Decode & Roles)<br/>3. Central Schema Validation (Body check)
    
    alt If validation or Auth fails
        Router-->>Client: HTTP 400/401 Custom JSON Error
    else Validated payload
        Router->>Controller: Invokes Controller Handler
    end

    Note over Controller: Extracts params/payload & delegates
    Controller->>Service: Calls service method bookingService.createBooking(data)
    
    Note over Service: Orchestrates business check:<br/>1. Verifies seat availability<br/>2. Starts SQL Transaction
    
    Service->>Repo: Requests DB queries inside transaction
    Repo->>DB: Executes parameterized SQL Queries
    DB-->>Repo: Returns Raw Rows
    Repo-->>Service: Parses & returns database entities
    
    Note over Service: 3. Confirms Booking<br/>4. Generates Ticket QR verification code
    
    Service->>Repo: Persists Ticket entity
    Repo->>DB: SQL Insert
    DB-->>Repo: Insert Complete
    Repo-->>Service: Ticket Entity
    
    Note over Service: 5. Commits SQL Transaction
    
    Service-->>Controller: Returns Ticket Domain Object
    Controller-->>Client: Returns HTTP 201 Created (Uniform Standard JSON)
```

---

## 📱 Shared Backend Strategy (Web & Mobile)

To minimize operational costs, maximize feature synchronization, and keep a clean codebase, Teguzh uses **One Backend API** to serve both the React Web App and the React Native Mobile App.

### Data Uniformity
The API delivers identical standardized payloads. The React Native mobile client handles layout optimizations for mobile screens, while the React Web frontend handles layout optimizations for administrative and staff desktop monitors.

### Cross-Origin Resource Sharing (CORS) Security
The backend includes robust CORS middleware (configured via `CORS_ORIGIN` in `.env`). In development, it permits wildcards (`*`). In production, it is tightly locked down to:
* The production administrative web domain.
* The mobile application’s custom scheme context (or trusted reverse proxy API paths).

---

## 🔒 Sessionless Stateless Architecture
Teguzh rejects stateful session cookies in favor of stateless, token-driven verification:
1. **Stateless JWTs:** User logins generate a high-entropy JSON Web Token (JWT) signed with `HS256` containing the user's ID, role, and email.
2. **Authorization Headers:** Clients store this token in secure client-side storage (e.g., `SecureStore` on React Native, memory or secured cookies on React Web) and attach it to the HTTP `Authorization: Bearer <token>` header of every authenticated request.
3. **No DB overhead for sessions:** The backend parses, verifies, and authenticates the token cryptographically on each request without running SQL sessions lookups, boosting performance.
