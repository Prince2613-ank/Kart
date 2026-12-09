# ADR-0002: Observability Stack, Test Pyramid & Load Benchmark Findings

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

To learn how high-traffic e-commerce systems behave under Big Billion Days bursts while maintaining `$0` SaaS spend, Kart needs end-to-end automated testing (unit, database/Valkey concurrency integration, and real Chromium E2E) alongside live metrics, searchable request logs, and load verification.

## Decision

1. **Test Pyramid:**
   - **Unit Tests (Vitest):** Fast in-memory tests covering HMAC-SHA256 webhook signatures, MIME/size validation, `imgproxy` URL building, and pricing invariants (`npm test`).
   - **Integration Tests (Vitest + Fastify `app.inject()`):** Runs real HTTP requests against PostgreSQL (`SELECT ... FOR UPDATE`), Valkey distributed locks, and multi-tenant Seller IDOR guards (`npm run test:integration`).
   - **E2E Browser Tests (Playwright Chromium):** Drives the complete user journey (`Search -> PDP -> Pincode -> Cart -> Mailpit OTP Login -> COD Checkout -> Cancel`) (`npm run test:e2e`). Notice this E2E run uncovered and fixed a guest-to-user cart merge gap when signing in directly from `/checkout`.
2. **Free Open-Source Observability (`docker-compose.observability.yml`):**
   - **Prometheus + `fastify-metrics`:** Scrapes `http://host.docker.internal:4001/metrics` every `5s` (`http_request_duration_seconds`, Node.js runtime vitals, and `kart_bullmq_jobs` queue depth).
   - **Loki + Promtail:** Fastify tees structured JSON Pino logs to `logs/api.log`, ingested by Promtail and indexed in Loki by `level` and `reqId` (`x-request-id`).
   - **Grafana (`http://localhost:3001`):** Pre-provisioned `Kart E-Commerce Observability` dashboard combining RPS, p95/p99 latency, 5xx rate, BullMQ depth, RSS memory, and Loki logs.
   - **Jaeger (`http://localhost:16686`) + Grafana k6:** Local distributed tracing UI and Dockerized k6 load generator (`infra/k6/big-billion-days.js`).

## Load Benchmark Results (300 Virtual Users)

Executed via `grafana/k6` (`infra/k6/big-billion-days.js`) ramping `50 -> 200 -> 300` VUs across Homepage SDUI, Meilisearch Search, Product Detail, and Pincode Serviceability:

- **Total Requests:** `49,932` (`1,658.9 req/s`)
- **HTTP Error Rate (`http_req_failed`):** `0.00%` (`0` failed requests)
- **Latency:** `avg = 43.16 ms`, `median = 31.5 ms`, `p(90) = 56.92 ms`, **`p(95) = 68.1 ms`** (threshold `< 400 ms`), `max = 6.93 s` during initial cold connection burst.

## Consequences

- Valkey cache-aside absorbs high read concurrency on hot routes (`/api/v1/pages/home`, `/search`, `/products/:slug`, `/serviceability`) while keeping `pgPool` (`max: 10`) protected for transactional writes (`checkout` / `payments`).
- Every pull request runs `format:check`, `lint`, `typecheck`, Vitest unit tests, production `build`, and PostgreSQL/Valkey/Meilisearch integration tests automatically in GitHub Actions.
