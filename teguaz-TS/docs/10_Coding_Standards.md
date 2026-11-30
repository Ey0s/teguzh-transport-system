# 10. Coding & Security Standards - Teguzh (ተጓዥ)

To maintain a clean, maintainable, and highly secure codebase that meets top-tier production criteria, all developers and AI contributors must adhere strictly to the guidelines defined in this document.

---

## 🎨 Clean Code & Design Principles

### 1. SOLID Design Compliance
* **Single Responsibility Principle (SRP):** Every class, service method, and repository function must have exactly one reason to change. 
  - *Example:* A routing file must only route requests; it must never validate bodies or execute business logic.
* **Open/Closed Principle (OCP):** Software components must be open for extension but closed for modification. 
  - *Example:* Adding a new payment gateway in Version 2 should be achieved by introducing a new gateway service implementation conforming to an established abstract payment contract, without changing the core `bookingService.confirmBooking` workflow.
* **Liskov Substitution Principle (LSP):** Subtypes must be substitutable for their base types.
* **Interface Segregation Principle (ISP):** Clients must not be forced to depend on interfaces they do not use.
* **Dependency Inversion Principle (DIP):** High-level modules must not depend on low-level modules; both must rely on abstractions.
  - *Example:* Services depend on repository interfaces, not concrete SQL connection pool implementations.

### 2. DRY (Don't Repeat Yourself) & KISS (Keep It Simple, Stupid)
* Encapsulate recurring database projection rows or query constraints into reusable Repository helper functions instead of writing repetitive raw SQL strings.
* Keep solutions as simple, concise, and direct as possible. Do not over-engineer speculative features before they are explicitly requested in active project phases.

---

## 🔐 Security Best Practices

### 1. Statelessly Guarding JWT Tokens
* Tokens must be signed on the server utilizing `jsonwebtoken` and high-entropy secret hashes:
  ```javascript
  import jwt from 'jsonwebtoken';
  const token = jwt.sign({ userId, role }, env.jwt.secret, { expiresIn: env.jwt.expiresIn });
  ```
* Store the token securely in native environments (`SecureStore` in React Native, secure cookies or application memory in React Web).
* Always parse tokens statelessly using the global `authMiddleware.js`, passing decrypted claims into `req.user` contexts.

### 2. Password Hashing
* Under no circumstances must raw user passwords touch the database.
* Always hash credentials using `bcryptjs` with a cost factor (salt rounds) of `12` inside the `userService` during signup:
  ```javascript
  import bcrypt from 'bcryptjs';
  const salt = await bcrypt.genSalt(12);
  const passwordHash = await bcrypt.hash(rawPassword, salt);
  ```

### 3. Preventing SQL Injection
* Never build SQL queries by concatenating raw strings with user inputs.
* **Mandatory parameterized queries:** Always use standard PostgreSQL parameter placeholders (`$1`, `$2`, etc.) in raw query executions:
  ```javascript
  // ✅ SECURE
  const sql = 'SELECT * FROM users WHERE email = $1;';
  const { rows } = await dbPool.query(sql, [email]);
  ```

### 4. Input Rate-Limiting
* Sensitive endpoints (such as `/api/v1/auth/login` and `/api/v1/bookings`) must be protected with request rate-limiting middlewares to prevent automated brute-force attacks and denial-of-service attempts.

---

## 💾 Database Transaction Management

For transactional pipelines modifying multiple tables (such as Bookings, Tickets, and Payments), developers must use atomic transactions to ensure data consistency.

### Standard Service-Transaction Model
To handle this cleanly within the Repository Pattern, the transaction client is passed as an optional argument to repositories:

```javascript
import { dbPool } from '../config/db.js';

export async function createBookingTransaction(bookingData) {
  // Obtain a dedicated client from the pool
  const client = await dbPool.connect();
  
  try {
    // 1. Begin SQL Transaction
    await client.query('BEGIN');
    
    // 2. Perform operations passing client as the runner context
    const booking = await bookingRepository.save(bookingData, client);
    const ticket = await ticketRepository.generate(booking.id, client);
    const payment = await paymentRepository.createLedger(booking.id, client);
    
    // 3. Commit SQL transaction physically
    await client.query('COMMIT');
    return { booking, ticket, payment };
  } catch (error) {
    // 4. Rollback completely on ANY downstream exception
    await client.query('ROLLBACK');
    throw error;
  } finally {
    // 5. Release client back to pg pool
    client.release();
  }
}
```

---

## 🚦 Input Validation Rules

No unvalidated, unstructured, or malicious data must ever penetrate our Controller layer.

* **Central Schema Definition:** Define strict schemas (using Joi or Zod) for every inbound write endpoint.
* **Middlewares Injection:** Attach a validation middleware immediately prior to the Controller call in the router file:
  ```javascript
  router.post('/buses', validateSchema(busSchema), busController.createBus);
  ```
* **Strict Validation Rules:**
  - Reject unknown keys in requests (`stripUnknown: false` or strict object checks).
  - Explicitly define string lengths, character patterns, integer boundaries, and valid list values (e.g., matching enum values).
