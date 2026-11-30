# Teguzh (ተጓዥ) - Smart Public Bus Transportation Management System

Teguzh (ተጓዥ - Amharic for "Traveler") is a production-quality, centralized public transportation platform designed to connect multiple bus companies into a single, cohesive, smart public bus management system. 

Instead of each bus company operating independently with fragmented processes, Teguzh provides a unified backend that serves both:
1. **React Web Application** (for administrators, bus company staff, and operators)
2. **React Native Mobile Application** (for passengers and drivers)

---

## 🚀 Project Overview

The core objective of Teguzh is to revolutionize public bus transit in Ethiopia and beyond. It facilitates unified route coordination, multi-company ticket reservation, live scheduling, and secure QR-code ticket verification via a single high-performance RESTful API.

### Technical Stack
* **Runtime & Backend Framework:** Node.js, Express.js (ES Modules)
* **Database:** PostgreSQL
* **API Style:** RESTful API
* **Security:** JWT Authentication, Role-Based Access Control (RBAC), bcryptjs hashing
* **Design Principles:** Clean Architecture, SOLID Principles, Repository Pattern, Fail-Fast Configuration

---

## 📁 Technical Documentation Directory

To maintain a production-grade codebase with high team alignment, we maintain a comprehensive documentation vault in the `docs/` folder. This is the single source of truth for developers, product managers, and AI assistants.

| Document | Title | Description |
|---|---|---|
| [AI_CONTEXT.md](./AI_CONTEXT.md) | **AI Context Map** | **Critical entry point for AI Coding Assistants.** Outlines coding rules, constraints, and instructions. |
| [docs/README.md](./docs/README.md) | **Documentation Index** | Main directory and catalog of the documentation portal. |
| [docs/01_Project_Overview.md](./docs/01_Project_Overview.md) | **Project Overview** | Vision, mission, problem statement, and scope of Teguzh. |
| [docs/02_System_Architecture.md](./docs/02_System_Architecture.md) | **System Architecture** | High-level component interactions, web vs. mobile flows, and request sequences. |
| [docs/03_Backend_Architecture.md](./docs/03_Backend_Architecture.md) | **Backend Architecture** | Clean Architecture, layered boundaries (Controller-Service-Repository), and dependency principles. |
| [docs/04_Database_Design.md](./docs/04_Database_Design.md) | **Database Design** | Detailed database schema, field definitions, UUID indexing, ER diagrams, and relation actions. |
| [docs/05_API_Architecture.md](./docs/05_API_Architecture.md) | **API Architecture** | REST API standard endpoints, request/response formats, pagination, filtering, and sorting conventions. |
| [docs/06_User_Roles.md](./docs/06_User_Roles.md) | **User Roles & Permission Matrix** | Comprehensive guide to the system's 6 user roles and access controls. |
| [docs/07_Project_Roadmap.md](./docs/07_Project_Roadmap.md) | **Project Roadmap (MVP & Beyond)** | Implementation phases, technical milestones, and testing requirements. |
| [docs/08_Folder_Structure.md](./docs/08_Folder_Structure.md) | **Folder Structure Map** | Guide to the exact folder hierarchy and file placement. |
| [docs/09_Git_Workflow.md](./docs/09_Git_Workflow.md) | **Git & Commit Workflow** | Branch naming rules, Pull Request guidelines, and Conventional Commits. |
| [docs/10_Coding_Standards.md](./docs/10_Coding_Standards.md) | **Coding & Security Standards** | Clean Code rules, validation logic, centralized error handling, and transaction management. |
| [docs/11_Future_Modules.md](./docs/11_Future_Modules.md) | **Future Extension Blueprints** | Integration strategies for non-MVP items: AI ETA, GPS, Payments, and Notifications. |

---

## 🛠️ Quick Start

### Prerequisites
* [Node.js](https://nodejs.org/) (v18.x or above)
* [PostgreSQL](https://www.postgresql.org/) (v14.x or above)

### Setup Instructions
1. **Clone the Repository:**
   ```bash
   git clone https://github.com/Ey0s/teguaz-TS.git
   cd teguaz-TS
   ```

2. **Install Dependencies:**
   ```bash
   npm install
   ```

3. **Configure Environment Variables:**
   * Copy the example file:
     ```bash
     cp .env.example .env
     ```
   * Open `.env` and configure your PostgreSQL database credentials, local PORT, and custom `JWT_SECRET`.

4. **Run the Server in Development Mode:**
   ```bash
   npm run dev
   ```

5. **Run the Server in Production Mode:**
   ```bash
   npm start
   ```

6. **Verify Server Status:**
   * Send a `GET` request to: `http://localhost:5000/api/v1/health`
   * Expected response:
     ```json
     {
       "status": "success",
       "message": "Teguzh (ተጓዥ) Smart Public Bus Transportation API is running healthy.",
       "timestamp": "2026-07-18T14:15:00.000Z",
       "env": "development"
     }
     ```

---

## 📄 Licensing & Contribution
This project is an academic Final Year Information Systems Project. All rights reserved. For development contributions, please follow the guidelines defined in [Git Workflow](./docs/09_Git_Workflow.md).
