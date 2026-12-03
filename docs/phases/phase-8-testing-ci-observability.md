# Phase 8: Automated Testing, CI/CD, Observability & Load Testing

- **Branch:** `feat/phase-8-observability-k6`
- **Prerequisites:** Phases 1–7 complete

---

## 1. Requirements

- **Functional:**
  - Unit tests for pure business logic (discount calculations, order state machine, HMAC signing).
  - Integration tests running real HTTP requests against PostgreSQL & Valkey (including the 10-parallel-checkout concurrency test).
  - End-to-End (E2E) browser test simulating a full user journey (`Search -> PDP -> Add to Cart -> OTP Login -> Checkout -> Order Tracking`).
  - Real-time observability dashboards (API RPS, p95/p99 latency, 5xx errors, BullMQ queue depth, searchable logs).
  - Load test simulating 200–500 virtual users ("Mini Big Billion Days").
- **Non-Functional:**
  - All tests run automatically in GitHub Actions CI before merging PRs.
  - `< 1%` error rate under 200+ concurrent virtual users in k6.

---

## 2. Tech Stack Used

| Tool / Library                                | License    | About the Stack & Why Used                                                  | Flipkart Production Equivalent  |
| :-------------------------------------------- | :--------- | :-------------------------------------------------------------------------- | :------------------------------ |
| **Vitest**                                    | MIT        | Blazing-fast TypeScript unit & API integration test runner                  | JUnit / TestNG / Jest           |
| **Playwright**                                | Apache-2.0 | Real Chromium E2E test automation (free & headless)                         | Selenium / Cypress / Playwright |
| **Prometheus + `@fastify/metrics`**           | Apache-2.0 | Scrapes `/metrics` endpoint (HTTP duration histograms, Node GC, DB pool)    | Prometheus                      |
| **Grafana + Loki + Promtail**                 | AGPL-3.0   | Unified dashboard for metrics + searchable `x-request-id` JSON logs         | Grafana + ELK Stack + Jaeger    |
| **OpenTelemetry (`@opentelemetry/sdk-node`)** | Apache-2.0 | Distributed request tracing across Web -> API -> Postgres/Valkey/Worker     | Jaeger / OpenTelemetry          |
| **Grafana k6**                                | AGPL-3.0   | Code-based HTTP load testing CLI simulating hundreds of concurrent shoppers | JMeter / Gatling / k6           |

---

## 3. How & Why It Works

1. **The Test Pyramid:** Unit tests catch math/logic bugs in 10ms; Integration tests prove SQL locks and Redis work together; Playwright E2E proves the real browser UI talks to the backend correctly.
2. **Finding Bottlenecks with k6 + Grafana:** Running k6 against your local stack exposes real production bottlenecks—such as missing PostgreSQL indexes, exhausted `pgPool` connections (`max: 10`), or N+1 queries—visible directly on Grafana's p95 latency graph.

---

## 4. Commands to Install & Run

```powershell
# Install Vitest & Playwright (100% free)
npm install -D vitest --workspace=@kart/api
npm install -D @playwright/test --workspace=@kart/web
npx playwright install chromium

# Install Prometheus metrics plugin in API
npm install fastify-metrics --workspace=@kart/api

# Run unit & integration tests
npm run test --workspaces --if-present

# Run Playwright E2E tests
npm run test:e2e --workspace=@kart/web

# Start observability stack (Prometheus + Grafana + Loki)
docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d

# Run Mini Big Billion Days load test (install k6 CLI free from k6.io / winget install k6)
k6 run infra/k6/big-billion-days.js
```

---

## 5. File & Folder Architecture

```text
docker-compose.observability.yml  # Prometheus, Grafana, Loki, Jaeger

infra/
├── prometheus/prometheus.yml     # Scrapes host.docker.internal:4001/metrics
├── grafana/dashboards/kart.json  # Pre-built RPS, p95 latency & error dashboard
└── k6/big-billion-days.js        # Load test script (Search + PDP + Flash-Sale Checkout)

apps/api/src/modules/**/*.test.ts # Unit & integration tests per feature group
apps/web/e2e/checkout.spec.ts     # Full Playwright browser E2E test
.github/workflows/ci.yml          # Updated to run unit, integration & E2E tests in CI
```

---

## 6. Codebase Description

- `apps/api/src/modules/checkout/checkout.test.ts`: Fires parallel `Promise.all` checkout requests on a 1-stock SKU and asserts `1` success + `N-1` `409` conflicts.
- `apps/web/e2e/checkout.spec.ts`: Launches headless Chromium, searches a product, checks pincode, logs in by reading the OTP from Mailpit's free JSON API (`http://localhost:8025/api/v1/messages`), and completes checkout.
- `infra/k6/big-billion-days.js`: Ramps from 50 -> 300 virtual users, enforcing thresholds (`http_req_duration p(95) < 400ms`, `http_req_failed < 1%`).

---

## 7. Definition of Done

- [ ] Unit, Integration, and Playwright E2E tests all pass cleanly in GitHub Actions CI.
- [ ] Grafana (`http://localhost:3001`) displays live RPS, p95 latency, and Loki logs filterable by `x-request-id`.
- [ ] k6 load test completes with `<1%` error rate and documented bottleneck fixes in `docs/adr/`.
