# Phase 1: Database Schema, Seed Data & OTP Authentication

- **Branch:** `feat/phase-1-auth-db`
- **Prerequisites:** Phase 0 complete & all Docker containers running

---

## 1. Requirements

- **Functional:**
  - Relational PostgreSQL schema covering users, addresses, sellers, categories, products, variants, inventory, carts, orders, payments, and page widgets.
  - Seed script creating realistic Indian e-commerce catalog data (phones, laptops, fashion, appliances), sellers, and pincodes.
  - Passwordless Email/Phone OTP login (`send` -> `verify` -> `refresh` -> `logout`) + Login Modal in Next.js.
  - Role-Based Access Control (`CUSTOMER`, `SELLER`, `ADMIN`).
- **Non-Functional:**
  - Money stored strictly as **integer paise** (`mrp_paise`, `selling_price_paise`) to prevent floating-point rounding bugs.
  - Rate-limited OTP requests (e.g., max 5 requests / 10 mins per email/IP) via Valkey.
  - Short-lived Access JWT (15m) + rotating Refresh Token stored in `HttpOnly` cookie and Valkey (supports instant logout/revocation).

---

## 2. Tech Stack Used

| Tool / Library                  | License    | About the Stack & Why Used                                                                   | Flipkart Production Equivalent          |
| :------------------------------ | :--------- | :------------------------------------------------------------------------------------------- | :-------------------------------------- |
| **Drizzle ORM + `drizzle-kit`** | Apache-2.0 | Type-safe SQL schema, migrations, and native support for `SELECT ... FOR UPDATE` and `JSONB` | Hibernate / MyBatis / jOOQ              |
| **`jose`**                      | MIT        | Zero-dependency, standards-compliant JWT signing/verification (`HS256`/`EdDSA`)              | Internal JWT / OAuth token service      |
| **`@fastify/cookie`**           | MIT        | Parses and signs `HttpOnly; SameSite=Lax` refresh token cookies                              | Edge session cookie handling            |
| **`@fastify/rate-limit`**       | MIT        | Sliding-window API rate limiting backed by Valkey                                            | Akamai Bot Manager / API Gateway        |
| **`nodemailer`**                | MIT        | Sends transactional OTP emails locally to **Mailpit** (`localhost:1025`)                     | Internal SMS/Email Notification Service |

---

## 3. How & Why It Works

1. **Why `JSONB` for Product Specs:** Phones have `RAM`, `Battery`, `Processor`; Shoes have `Size`, `Sole Material`. Instead of creating 100 nullable SQL columns, `products.specs` (`JSONB`) stores category-specific attributes while keeping pricing, SKUs, and inventory strongly relational.
2. **Refresh Token Rotation:** When `/auth/refresh` is called, the old refresh token ID (`jti`) is deleted from Valkey and a new one is issued. If a stolen token is reused, Valkey detects the missing `jti` and revokes the session family.

---

## 4. Commands to Install & Run

```powershell
# Install Phase 1 packages in API & Worker
npm install drizzle-orm jose @fastify/cookie @fastify/rate-limit --workspace=@kart/api
npm install -D drizzle-kit --workspace=@kart/api
npm install nodemailer --workspace=@kart/worker
npm install -D @types/nodemailer --workspace=@kart/worker

# Generate & apply SQL migrations to PostgreSQL (port 5433)
npm run db:generate --workspace=@kart/api
npm run db:migrate --workspace=@kart/api

# Seed initial catalog, sellers, test users & pincodes
npm run db:seed --workspace=@kart/api

# Inspect OTP emails sent locally
# Open http://localhost:8025 (Mailpit Web UI)
```

---

## 5. File & Folder Architecture

```text
apps/api/src/
├── db/
│   ├── schema/
│   │   ├── users.ts              # users, addresses, sellers
│   │   ├── catalog.ts            # categories, products, product_variants, inventory, reviews
│   │   ├── orders.ts             # carts, cart_items, orders, order_items, payments
│   │   ├── widgets.ts            # page_widgets, pincode_serviceability
│   │   └── index.ts
│   ├── migrations/               # Auto-generated SQL migration files
│   ├── client.ts                 # Drizzle instance wrapping pgPool
│   └── seed.ts                   # Idempotent seed script
├── common/middleware/
│   └── authGuard.ts              # verifyJwt + requireRole('SELLER' | 'ADMIN')
└── modules/auth/
    ├── auth.schema.ts            # Zod schemas (SendOtp, VerifyOtp)
    ├── auth.repository.ts        # User lookup / upsert queries
    ├── auth.service.ts           # OTP generation, Valkey TTL, JWT & refresh rotation
    └── auth.routes.ts            # /api/v1/auth/*

apps/worker/src/handlers/
└── sendOtpEmail.ts               # Sends OTP email to Mailpit via Nodemailer

apps/web/src/components/auth/
└── LoginModal.tsx                # Flipkart-style 2-column OTP login popup
```

---

## 6. Codebase Description

- `apps/api/src/db/schema/*.ts`: Defines every table, foreign key, `CHECK (available_qty >= 0)` constraint, and composite index.
- `apps/api/src/modules/auth/auth.service.ts`: Stores `otp:<email>` (hashed OTP, 5-min TTL) in Valkey, enqueues `SEND_OTP_EMAIL` to BullMQ, verifies OTP using constant-time comparison, and issues JWT + refresh cookie.
- `apps/api/src/common/middleware/authGuard.ts`: Fastify `preHandler` hook extracting `Bearer <token>`, attaching `req.user`, and enforcing RBAC.
- `apps/web/src/components/auth/LoginModal.tsx`: Replicates Flipkart's blue left panel ("Looks like you're new here!") + OTP input flow.

---

## 7. Definition of Done

- [ ] All migrations apply cleanly on a fresh database (`npm run db:migrate`).
- [ ] `POST /api/v1/auth/otp/send` delivers an OTP email visible in Mailpit (`localhost:8025`).
- [ ] Repeated OTP spam (>5 requests) returns `429 Too Many Requests`.
- [ ] `POST /api/v1/auth/otp/verify` sets `HttpOnly` refresh cookie and returns access JWT.
- [ ] Calling a `SELLER`-only route with a `CUSTOMER` token returns `403 Forbidden`.
