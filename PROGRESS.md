# Kart — Live SDLC Progress Tracker

> **How to use this file:** Whenever you stop coding (even mid-task), update **Current Active Task** and **Session Handoff Note** below. Whenever you come back after a break, read those two boxes first—or ask Antigravity: _"Read PROGRESS.md and tell me what is next."_

---

## Current Active Task

- **Active Phase:** Phases 0–8 Complete (Full SDLC Flipkart Clone Operational)
- **Current Branch:** `feat/phase-8-observability-k6`
- **Verify Full Stack Locally:**
  ```bash
  npm run infra:obs:up
  npm run dev:api
  npm run dev:worker
  npm run dev:web
  npm test
  npm run test:integration
  npm run test:e2e
  ```

---

## Phase Checklist

> Detailed architecture, stack, install commands & file trees for every phase live in [docs/phases/README.md](./docs/phases/README.md).

### Phase 0: Engineering Foundation & Local Infrastructure

- [x] Monorepo workspaces (`apps/web`, `apps/api`, `apps/worker`, `packages/shared`)
- [x] 100% Free Open-Source Docker Compose (`postgres`, `valkey`, `meilisearch`, `seaweedfs`, `mailpit`)
- [x] Fastify API `/health` endpoint with Postgres/Valkey/Meilisearch/SeaweedFS S3 probes & `x-request-id`
- [x] BullMQ Worker connected to Valkey (`kart-events` queue)
- [x] Next.js SSR starter storefront showing live system status
- [x] Run `npm run infra:up` with Docker Desktop open and confirm all 4 probes show `up` at `http://localhost:3000` (and `http://localhost:4001/health`)

### Phase 1: Database Schema, Seed Data & OTP Auth

- [x] Set up Drizzle ORM schema in `apps/api` (`users`, `addresses`, `sellers`, `categories`, `products`, `product_variants`, `inventory`, `reviews`, `carts`, `cart_items`, `orders`, `order_items`, `payments`, `page_widgets`, `pincode_serviceability`)
- [x] Run initial SQL migration + write seed script (5 categories, 7 products, 9 variants, sellers, pincodes, page widgets)
- [x] Build `POST /api/v1/auth/otp/send` (Valkey 5m TTL + rate limit + email via BullMQ -> Mailpit)
- [x] Build `POST /api/v1/auth/otp/verify`, `/refresh` (HttpOnly cookie + Valkey rotation), `/logout`, `/me`
- [x] Add RBAC middleware (`CUSTOMER`, `SELLER`, `ADMIN`) + Flipkart-style Login Modal on Web

### Phase 2: Server-Driven UI Homepage & Design System

- [x] Build `GET /api/v1/pages/:slug` returning MultiWidget JSON cached in Valkey (`X-Cache: HIT|MISS`)
- [x] Build `<WidgetRenderer />` (`CATEGORY_STRIP`, `HERO_CAROUSEL`, `DEALS_ROW`, `GRID_4X4`, `BANK_OFFER_STRIP`)
- [x] Set up Redux Toolkit store + Flipkart Header/Footer + Next.js SSR homepage

### Phase 3: Search Engine, Faceted Filters & Caching

- [x] Index variants into Meilisearch (`search:reindex` + BullMQ `SYNC_SEARCH_VARIANT` worker)
- [x] Build `GET /api/v1/search` & `GET /api/v1/search/suggest` with typo tolerance, facets & Valkey cache
- [x] Build Product Listing Page (`/search`) with left sticky facet sidebar, sort tabs & autocomplete

### Phase 4: Product Detail Page (PDP), Pincode Check & Cart

- [x] Build PDP API (`GET /products/:slug`, `GET /serviceability`, `POST /products/:id/reviews`) with Valkey cache-aside
- [x] Build PDP UI (`/p/[slug]`: sticky image gallery + zoom, variant selector, pincode check, specs, reviews)
- [x] Build Cart API & UI (`/cart`: guest preview, guest-to-user merge on login, save for later & server-side price totals)

### Phase 5: Concurrency-Safe Checkout & Idempotent Payments

- [x] Build 4-step Flipkart accordion checkout UI (`/checkout`) + saved/new Delivery Addresses API
- [x] Build `POST /api/v1/checkout` with `Idempotency-Key`, Valkey lock + Postgres `SELECT ... FOR UPDATE`
- [x] Build free local Mock Payment Gateway (`/mock-pay/[paymentId]`) + HMAC-SHA256 webhook + 15-min stock release worker
- [x] Verify 10-parallel-checkout race-condition test (`1` win, `9` `409 Conflict`)

### Phase 6: Async Event Worker & Order Tracking

- [x] Add Gotenberg container (`localhost:3005`) for HTML-to-PDF invoices + SeaweedFS 5-min presigned download URLs
- [x] Wire `ORDER_CONFIRMED` -> Worker generates GST PDF, uploads to SeaweedFS, emails attachment via Mailpit + DLQ (`kart-events-dlq`)
- [x] Build My Orders (`/orders`) & Order Tracking page (`/orders/[id]`) with step progress bar & `POST /orders/:id/cancel`

### Phase 7: Seller Portal & Media Upload Pipeline

- [x] Build `/seller` dashboard with presigned SeaweedFS image uploads (`imgproxy` WebP) + SKU stock/price edits
- [x] Auto-invalidate Valkey cache & enqueue Meilisearch re-index on SKU update + multi-tenant IDOR protection & order fulfillment

### Phase 8: Testing, CI/CD, Observability & Load Testing

- [x] Unit + Integration tests (Postgres/Valkey concurrency & IDOR) + Playwright E2E checkout test
- [x] GitHub Actions CI pipeline (lint, typecheck, unit tests, integration tests with Postgres/Valkey/Meilisearch services)
- [x] Add Prometheus + Grafana + Loki + Promtail + Jaeger + k6 load test (300 VUs, 0.00% errors, 68.1ms p95)

---

## Session Handoff Notes

- **2026-12-01:** Scaffolded Phase 0 monorepo at `C:\Users\princ\Desktop\Kart`.
- **2026-12-03:** Completed Phase 1 on `feat/phase-1-auth-db` (15-table Drizzle PostgreSQL schema, initial migration + seed, Valkey OTP + BullMQ Mailpit worker, JWT + HttpOnly refresh rotation, RBAC guard, and Web Login Modal). Next: commit & merge `feat/phase-1-auth-db`, then start Phase 2 (`feat/phase-2-sdui-homepage`).
- **2026-12-03:** Completed Phase 2 on `feat/phase-2-sdui-homepage` (MultiWidget shared schemas, `/api/v1/pages/:slug` with Valkey cache-aside, Redux Toolkit store, Embla carousel, Flipkart design system & SSR homepage). Next: commit & merge PR into `develop`, then start Phase 3 (`feat/phase-3-search-cache`).
- **2026-12-03:** Completed Phase 3 on `feat/phase-3-search-cache` (Meilisearch indexer + CLI + worker sync, `/api/v1/search` & `/suggest` with O(1) versioned Valkey cache, debounced SearchAutocomplete, and URL-synced faceted `/search` PLP). Next: commit & merge PR into `develop`, then start Phase 4 (`feat/phase-4-pdp-cart`).
- **2026-12-09:** Completed Phase 4 on `feat/phase-4-pdp-cart` (Catalog/Serviceability/Reviews API with Valkey cache-aside, Cart CRUD + guest preview + stock-capped merge, split sticky `/p/[slug]` PDP, and `/cart`). Next: commit & merge PR into `develop`, then start Phase 5 (`feat/phase-5-checkout-payments`).
- **2026-12-09:** Completed Phase 5 on `feat/phase-5-checkout-payments` (Addresses API, deadlock-free Valkey + `SELECT FOR UPDATE` Checkout, `Idempotency-Key`, HMAC-SHA256 Mock Payment Gateway, 15-min expiry worker, and 10-thread concurrency test). Next: merge Phase 4 & 5 PRs into `develop`, then start Phase 6 (`feat/phase-6-worker-orders`).
- **2026-12-09:** Completed Phase 6 on `feat/phase-6-worker-orders` (Gotenberg GST Tax Invoice PDF pipeline, SeaweedFS presigned download URLs, Mailpit attachment email, BullMQ DLQ, Order Cancellation with stock restore, `/orders` and `/orders/[id]` tracking UI). Next: start Phase 7 (`feat/phase-7-seller-media`).
- **2026-12-09:** Completed Phase 7 on `feat/phase-7-seller-media` (`imgproxy` MIT WebP container + SeaweedFS direct CORS presigned PUT uploads, `/api/v1/seller/*` RBAC & multi-tenant IDOR protection, Valkey PDP/search invalidation + BullMQ `SYNC_SEARCH_VARIANT`, `/seller`, `/seller/products`, and `/seller/orders` fulfillment UI). Next: start Phase 8 (`feat/phase-8-observability-tests`).
- **2026-12-09:** Completed Phase 8 on `feat/phase-8-observability-k6` (Vitest unit + DB/Valkey concurrency integration suites, Playwright E2E checkout journey uncovering & fixing guest-cart merge on `/checkout`, Prometheus `/metrics`, Grafana + Loki + Promtail `reqId` logs + Jaeger, CI integration job, and 300-VU k6 benchmark achieving `49,932` reqs at `1,658.9 req/s`, `68.1ms` p95, `0.00%` error rate).
