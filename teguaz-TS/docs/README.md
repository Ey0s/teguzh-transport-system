# Teguzh (ተጓዥ) - System Architecture & Technical Documentation

Welcome to the technical documentation library for **Teguzh (ተጓዥ)**, the Smart Public Bus Transportation Management System. 

This portal contains highly comprehensive, production-grade technical blueprints, models, standards, workflows, and specifications. It acts as the single source of truth for engineering teams, architects, QA personnel, and AI developer agents.

---

## 🗂️ Documentation Directory

Please navigate through the documentation utilizing the sequential modules below:

### 🌟 Foundational & Strategic Docs
1. **[01 Project Overview](./01_Project_Overview.md)**
   * Outlines the vision, mission, specific market problems in Ethiopia's bus transit system, and MVP system boundaries.
2. **[02 System Architecture](./02_System_Architecture.md)**
   * Describes high-level component diagrams, B2C mobile client and B2B web client data flow, and end-to-end request-response loops.
3. **[03 Backend Architecture](./03_Backend_Architecture.md)**
   * Breaks down Clean Layered Architecture, boundaries of Controllers, Services, and Repositories, and standard dependency structures.

### 💾 Data & Endpoint Specs
4. **[04 Database Design](./04_Database_Design.md)**
   * Deep-dive into our PostgreSQL database schema. Outlines precise fields, indices, triggers, cascading guidelines, and Entity-Relationship maps.
5. **[05 API Architecture](./05_API_Architecture.md)**
   * Detailed REST API blueprint, path layouts, request/response models, global query structures (filtering, pagination, sorting), and error protocols.
6. **[06 User Roles & Permission Matrix](./06_User_Roles.md)**
   * Deep analysis of the system's 6 specific user roles (Passenger, Driver, Inspector, Company Admin, System Admin, Super Admin) and their secure access matrices.

### 🛠️ Process & Operational Guidelines
7. **[07 Project Roadmap](./07_Project_Roadmap.md)**
   * Systematic breakdown of development phases, milestone gates, quality assurances, and verification testing strategies.
8. **[08 Folder Structure Map](./08_Folder_Structure.md)**
   * Complete mapping of directories and the operational role of every single folder and file within the workspace.
9. **[09 Git & Branch Workflow](./09_Git_Workflow.md)**
   * Our development branch workflow, pull request checklist standards, and Conventional Commits templates.
10. **[10 Coding & Security Standards](./10_Coding_Standards.md)**
    * Core practices: SOLID design, database transaction bounds, user authentication security, rate-limiting, and error logging principles.

### 🔮 Future Scaling Blueprints
11. **[11 Future Module Blueprints](./11_Future_Modules.md)**
    * Blueprint designs for seamlessly adding AI ETA/passenger forecasting, GPS logging, Socket.IO updates, and Chapa/Telebirr payment gateways without rewriting Version 1 core logic.

---

## 📜 Principles & Standards Adhered To
All technical solutions in the Teguzh system must actively comply with:
* **The Dependency Rule:** Dependencies must always point inwards toward domain/service levels.
* **Statelessness:** No sessions stored in memory; complete standard JWT-driven endpoints.
* **Fail-Fast Configuration:** Validate critical items (such as environment variables) instantly upon server bootstrap.
* **Data Integrity First:** Always protect the ledger, booking counts, and ticket numbers with robust SQL transactional blocks.
