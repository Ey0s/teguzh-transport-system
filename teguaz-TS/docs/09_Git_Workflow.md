# 09. Git & Commit Workflow - Teguzh (ተጓዥ)

To maintain a clean, traceable, and highly professional development history in our Git repository, we adhere strictly to the following branching models and commit conventions.

---

## 🔀 Branching Strategy

We enforce a **Feature-Branch Git Workflow** where developers never push code directly to the primary branches:

```
        (Feature: Auth Module)  o-------o-------o (PR to main)
                               /                 \
main ─────────────────────────o───────────────────o─────────────────────
```

### Primary Branches
1. **`main`:** The absolute source of truth. Represents the stable, production-ready release branch. Any code merged into `main` must pass all integration tests, schema migrations validation, and peer code reviews.

### Temporary Development Branches
* **Feature Branches (`feature/feature-name`):** Used for creating new functional modules.
  * *Example:* `feature/auth-jwt-guard`, `feature/route-template-builder`
* **Bugfix Branches (`bugfix/bug-description`):** Used for resolving operational errors in active development.
  * *Example:* `bugfix/prevent-seat-overlap`
* **Hotfix Branches (`hotfix/hot-description`):** Used to resolve critical production bugs on the active `main` branch.

---

## 📝 Commit Standards: Conventional Commits

We enforce the **Conventional Commits** specification. Commit messages must be structured with a clean, predictive type, scope, and description:

```text
<type>(<scope>): <short description>

[optional body description explaining the 'why' behind the change]
```

### Commit Types
* **`feat`:** A brand new functional feature.
  * *Example:* `feat(auth): add passenger login service and jwt issuer`
* **`fix`:** An operational bugfix.
  * *Example:* `fix(booking): resolve race-condition on concurrent seat booking`
* **`refactor`:** Code changes that neither fix a bug nor add a feature.
  * *Example:* `refactor(db): isolate raw SQL pool client from service layer`
* **`docs`:** Documentation adjustments only.
  * *Example:* `docs(api): update route specifications for trips catalog`
* **`test`:** Adding missing tests or refactoring testing configurations.
  * *Example:* `test(auth): implement signup body validation tests`
* **`chore`:** Package updates, environment setup modifications, or asset adjustments.
  * *Example:* `chore(deps): update pg-pool package to latest patch`

---

## 🚀 Recommended Separated Commits Rule

To maintain clean Git diff history, do not group infrastructure, documentation, database schemas, and endpoints into a single monolithic commit. **Commit logical components separately.**

Here is the ideal commit order when developing a new module:
1. **Commit 1:** Database Schema Migration
   * `feat(db): create migration for buses and fleet tables`
2. **Commit 2:** Data Access Layer (Repositories)
   * `feat(fleet): implement bus repository with query helpers`
3. **Commit 3:** Business Logic Layer (Services)
   * `feat(fleet): implement bus register service with company checks`
4. **Commit 4:** Routes & Controllers
   * `feat(fleet): add bus routes and thin controller handlers`
5. **Commit 5:** Validation Rules
   * `feat(fleet): attach plate number Joi validations to bus routes`
6. **Commit 6:** Documentation Update
   * `docs(api): update buses management endpoint specifications`

---

## 🤝 Pull Request (PR) & Merging Guidelines

Before merging any code from a feature branch into `main`, the developer must open a Pull Request (PR) and satisfy the following checklist:

### PR Checklist
* [ ] **Compilation:** The backend starts up cleanly in development mode with `npm run dev`.
* [ ] **Code Linting:** The code complies with ES6 formatting and has zero syntax issues.
* [ ] **No Monoliths:** Commits are logical, small, and follow Conventional Commits guidelines.
* [ ] **No Direct Queries:** No SQL statement resides inside a service or controller.
* [ ] **Security Guards:** Highly sensitive endpoints (e.g., adding buses, creating routes) contain appropriate auth and role-checking middlewares.
* [ ] **Fail-Safe Configs:** No hardcoded variables exist; everything relies on the validated `src/config/env.js`.
* [ ] **Centralized Error Handling:** Standard operational errors are thrown as `AppError`.
