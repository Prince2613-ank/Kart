# Kart — Live SDLC Progress Tracker

> **How to use this file:** Whenever you stop coding (even mid-task), update **Current Active Task** and **Session Handoff Note** below. Whenever you come back after a break, read those two boxes first—or ask Antigravity: _"Read PROGRESS.md and tell me what is next."_

---

## Current Active Task

- **Active Phase:** Phase 0 Complete -> Ready to start **Phase 1 (Database Schema, Seed Script & OTP Auth)**
- **Next Immediate Command to Verify Phase 0:**
  ```bash
  npm run infra:up
  npm run dev:api
  # In another terminal:
  npm run dev:web
  # Open http://localhost:3000 and http://localhost:4001/health
  ```

---

## Phase Checklist

### Phase 0: Engineering Foundation & Local Infrastructure

- [x] Monorepo workspaces (`apps/web`, `apps/api`, `apps/worker`, `packages/shared`)
- [x] 100% Free Open-Source Docker Compose (`postgres`, `valkey`, `meilisearch`, `seaweedfs`, `mailpit`)
- [x] Fastify API `/health` endpoint with Postgres/Valkey/Meilisearch/SeaweedFS S3 probes & `x-request-id`
- [x] BullMQ Worker connected to Valkey (`kart-events` queue)
- [x] Next.js SSR starter storefront showing live system status
- [x] Run `npm run infra:up` with Docker Desktop open and confirm all 4 probes show `up` at `http://localhost:3000` (and `http://localhost:4001/health`)

### Phase 1: Database Schema, Seed Data & OTP Auth

- [ ] Set up Prisma (or Drizzle) schema in `apps/api` (`users`, `addresses`, `sellers`, `categories`, `products`, `product_variants`, `inventory`, `carts`, `cart_items`, `orders`, `order_items`, `payments`, `page_widgets`)
- [ ] Run initial SQL migration + write seed script (5 categories, 50+ products, 150+ variants, pincodes)
- [ ] Build `POST /api/v1/auth/otp/send` (Valkey 5m TTL + rate limit + email via Mailpit)
- [ ] Build `POST /api/v1/auth/otp/verify`, `/refresh` (HttpOnly cookie + Valkey rotation), `/logout`
- [ ] Add RBAC middleware (`CUSTOMER`, `SELLER`, `ADMIN`) + Login modal on Web

### Phase 2: Server-Driven UI Homepage & Design System

- [ ] Build `GET /api/v1/pages/home` returning MultiWidget JSON cached in Valkey
- [ ] Build `<WidgetRenderer />` (`HERO_CAROUSEL`, `CATEGORY_STRIP`, `DEALS_ROW`, `GRID_4X4`, `BANK_OFFER_STRIP`)
- [ ] Set up Redux Toolkit store with Next.js SSR state hydration

### Phase 3: Search Engine, Faceted Filters & Caching

- [ ] Index variants into Meilisearch (typo tolerance + filterable facets)
- [ ] Build `GET /api/v1/search` & `GET /api/v1/search/suggest`
- [ ] Build Product Listing Page (PLP) with left sticky facet sidebar synced to URL query params

### Phase 4: Product Detail Page (PDP), Pincode Check & Cart

- [ ] Build PDP (sticky image gallery + zoom, variant matrix selector, pincode serviceability, specs, reviews)
- [ ] Build Cart API & UI (guest cart merge on login + server-side price recalculation)

### Phase 5: Concurrency-Safe Checkout & Idempotent Payments

- [ ] Build 4-step Flipkart accordion checkout UI
- [ ] Build `POST /api/v1/checkout` with `Idempotency-Key`, Valkey lock + Postgres `SELECT ... FOR UPDATE`
- [ ] Integrate free local Mock Payment Gateway (HMAC webhook signature + COD) + 15-min stock release job

### Phase 6: Async Event Worker & Order Tracking

- [ ] Add Gotenberg container for HTML-to-PDF invoices + MinIO presigned download URLs
- [ ] Wire `OrderConfirmed` -> Worker generates invoice + sends Mailpit email + updates Meilisearch stock
- [ ] Build My Orders tracking page (`Ordered -> Packed -> Shipped -> Delivered`)

### Phase 7: Seller Portal & Media Upload Pipeline

- [ ] Build `/seller` dashboard with presigned MinIO image uploads + SKU stock/price edits
- [ ] Auto-invalidate Valkey cache & enqueue Meilisearch re-index on SKU update

### Phase 8: Testing, CI/CD, Observability & Load Testing

- [ ] Unit + Integration tests (Postgres/Valkey) + Playwright E2E checkout test
- [ ] GitHub Actions CI pipeline
- [ ] Add Prometheus + Grafana + Loki + k6 load test (200–500 virtual users)

---

## Session Handoff Notes

- **2026-12-01:** Scaffolded Phase 0 monorepo at `C:\Users\princ\Desktop\Kart`. Next step: open Docker Desktop, run `npm run infra:up`, and start Phase 1 (PostgreSQL schema + OTP Auth).
