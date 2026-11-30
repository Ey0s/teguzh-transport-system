# 08. Folder Structure - Teguzh (ተጓዥ)

To keep our codebase highly organized, professional, and compliant with Clean Architecture principles, we adhere to a strict folder structure. This document maps every directory and defines the exact files that belong in each location.

---

## 📁 Workspace Structural Map

```text
teguaz-TS/
├── .env                  # Local environment variables configuration (ignored in git)
├── .env.example          # Baseline template of env values for developers
├── .gitignore            # System, dependency, and security exclusion profiles
├── AI_CONTEXT.md         # Critical architecture overview & coding rules for AI agents
├── package.json          # Node.js project manifests, metadata, and scripts definitions
├── README.md             # Welcome guide, quickstart, and documentation entry index
│
├── docs/                 # Professional technical specifications directory
│   ├── README.md         # Documentation entry catalog
│   ├── 01_Project_Overview.md
│   ├── 02_System_Architecture.md
│   ├── 03_Backend_Architecture.md
│   ├── 04_Database_Design.md
│   ├── 05_API_Architecture.md
│   ├── 06_User_Roles.md
│   ├── 07_Project_Roadmap.md
│   ├── 08_Folder_Structure.md
│   ├── 09_Git_Workflow.md
│   ├── 10_Coding_Standards.md
│   └── 11_Future_Modules.md
│
└── src/                  # Direct application source files
    ├── app.js            # Express application instantiation & middleware registration pipeline
    ├── server.js         # Port listener, DB pool starter, and unhandled exception guards
    │
    ├── config/           # Database pools, external credentials, and verified configs
    │   └── env.js        # Environment configurations validator (Fail-Fast principle)
    │
    ├── constants/        # Global read-only static states
    │   └── statusCodes.js# Predefined operational HTTP response statuses
    │
    ├── controllers/      # Thin routing adapters (req extraction & res mapping)
    │   └── authController.js
    │
    ├── helpers/          # Side-effect-free utility calculations
    │   └── dateHelper.js # Date formatting, day-of-week parsing utilities
    │
    ├── middlewares/      # Intermediary interceptors (Auth, RBAC, Errors)
    │   └── errorMiddleware.js
    │
    ├── models/           # Domain schemas and structural models definitions
    │   └── userModel.js
    │
    ├── repositories/     # Data Access layer (raw SQL runs on PostgreSQL)
    │   └── userRepository.js
    │
    ├── routes/           # Routing lists connecting paths to controllers
    │   └── authRoutes.js
    │
    ├── services/         # Pure business logic core
    │   └── authService.js
    │
    ├── utils/            # Structural helper classes
    │   └── AppError.js   # Centralized operational Error class
    │
    └── validators/       # Input validation schemas (Joi or Zod files)
        └── authValidator.js
```

---

## 🔍 Detailed Folder Roles & Compliance Guidelines

### 🛠️ Directory Breakdown

#### `src/config/`
Holds static setup definitions. No raw logic allowed. Files should only validate and expose verified parameters (e.g., configuring CORS thresholds or DB credentials).

#### `src/constants/`
Holds read-only parameters. Enforces standardization across our system. Examples: `roles.js` defining strings like `SUPER_ADMIN`, and `httpStatuses.js` defining status codes like `200` or `401`.

#### `src/controllers/`
The web adapters layer. Functions must be lightweight.
* **Prohibited:** Under no circumstances should database client pools or SQL files be imported here. Controllers must strictly delegate to Services.

#### `src/helpers/`
Small, pure, stateless functions. These are utility operations that do not affect application state.
* **Prohibited:** Do not call Repositories or access environment configs from helpers. Keep them mathematically pure.

#### `src/middlewares/`
Houses request interceptors. This is the security and error boundary.
* **Allowed:** Token validation checks, role validations, logging trackers, request rate-limiters, and the global error handler.

#### `src/models/`
Defines structural templates. Since we are using standard Node-pg client pools, the `models` folder contains structural schemas, validation schemas, or database entities that represent rows.

#### `src/repositories/`
The exclusive gatekeepers of the database.
* **Allowed:** Direct parameterized SQL `SELECT`, `INSERT`, `UPDATE`, `DELETE` statements.
* **Prohibited:** Storing business rule logic here is strictly forbidden.

#### `src/routes/`
Defines API endpoints. Maps paths directly to Controllers, attaching validation and security guards as middlewares.

#### `src/services/`
The absolute engine of the business.
* **Allowed:** Coordinates multiple repository operations, handles bcrypt password hashing, calculates ticket price structures, checks user permissions, and structures database transaction boundaries.
* **Prohibited:** Never import Express `req` or `res` objects.

#### `src/utils/`
Houses global classes. Useful for core utility components like the central custom Error constructor (`AppError.js`) or cryptographical hash helpers.

#### `src/validators/`
Houses dynamic payload schemas (e.g., Joi or Zod structures). Files are imported as validation middlewares inside routes to filter out bad payloads before they reach controllers.
