# Phase 0: Engineering Foundation, Monorepo & Local Infrastructure

- **Branch:** `main` / `develop`
- **Status:** Completed

---

## 1. Requirements

- **Functional:**
  - Monorepo connecting `web` (frontend), `api` (backend), `worker` (background jobs), and `shared` (contracts).
  - `/health` endpoint verifying connectivity to PostgreSQL, Valkey, Meilisearch, and SeaweedFS.
  - Storefront starter UI displaying live dependency health cards.
- **Non-Functional:**
  - `$0` cost — 100% free open-source tools running locally via Docker Compose.
  - Automated code formatting, linting, typechecking, and CI pipeline on every push/PR.

---

## 2. Tech Stack Used

| Tool / Library                             | License      | About the Stack & Why Used                                                    | Flipkart Production Equivalent           |
| :----------------------------------------- | :----------- | :---------------------------------------------------------------------------- | :--------------------------------------- |
| **npm workspaces**                         | MIT          | Shares `@kart/shared` types across apps without publishing packages           | Internal monorepo / artifact registry    |
| **Next.js 15 + React 19 + Tailwind**       | MIT          | Server-Side Rendering (SSR) for SEO & fast First Contentful Paint             | React.js + Node.js SSR + custom CSS      |
| **Fastify 5 + TypeScript**                 | MIT          | Lightweight, high-throughput Node.js HTTP framework with built-in Pino logger | Java (Dropwizard/Spring Boot) + Node BFF |
| **BullMQ**                                 | MIT          | Valkey/Redis-backed job queue with retries and concurrency control            | Apache Kafka + internal task queues      |
| **PostgreSQL 16**                          | PostgreSQL   | Primary ACID relational database (`localhost:5433`)                           | MySQL (ALTAIR) / TiDB                    |
| **Valkey 8**                               | BSD-3-Clause | True open-source Linux Foundation fork of Redis (`localhost:6379`)            | Aerospike / Redis                        |
| **Meilisearch v1.12**                      | MIT          | Fast typo-tolerant search engine & facet filter server (`localhost:7700`)     | Apache Solr / Elasticsearch              |
| **SeaweedFS**                              | Apache-2.0   | Single-container S3-compatible object storage (`localhost:8333`)              | AWS S3 / internal object store           |
| **Mailpit**                                | MIT          | Local SMTP server + web inbox (`localhost:8025`) for testing emails           | SendGrid / internal notification bus     |
| **ESLint + Prettier + Husky + Commitlint** | MIT          | Enforces clean code style & Conventional Commits before every commit          | Internal CI lint & commit gates          |

---

## 3. How & Why It Works

- **Modular Monolith:** Keeps `api` in one deployable process with strict domain folders (`src/modules/<feature>/`) so you learn clean boundaries without managing 50 servers.
- **Correlation IDs (`x-request-id`):** Fastify generates or forwards `x-request-id` on every request and attaches it to logs and error responses—essential for debugging production issues.
- **Global Error Handler:** Converts `ZodError` and typed `AppError` exceptions into uniform JSON responses instead of leaking stack traces.

---

## 4. Commands to Install & Run

```powershell
# Install all workspace dependencies
npm install

# Start 100% free Docker infrastructure (Postgres, Valkey, Meilisearch, SeaweedFS, Mailpit)
npm run infra:up

# Check running containers
docker compose ps

# Start API, Worker, and Web in separate terminals
npm run dev:api
npm run dev:worker
npm run dev:web

# Run CI quality checks locally
npm run format:check
npm run lint
npm run typecheck
npm run build
```

---

## 5. File & Folder Architecture

```text
Kart/
├── .github/
│   ├── workflows/ci.yml              # GitHub Actions CI (format, lint, typecheck, build)
│   ├── dependabot.yml                # Grouped weekly dependency PRs
│   ├── CODEOWNERS                    # Ownership rules
│   ├── PULL_REQUEST_TEMPLATE.md      # PR review checklist
│   └── ISSUE_TEMPLATE/               # Feature & bug templates
├── .husky/
│   ├── pre-commit                    # Runs lint-staged on staged files
│   └── commit-msg                    # Enforces Conventional Commits via commitlint
├── apps/
│   ├── api/src/
│   │   ├── common/errors/AppError.ts
│   │   ├── common/middleware/errorHandler.ts
│   │   ├── config/env.ts             # Zod env validation
│   │   ├── lib/clients.ts            # PG, Valkey, Meilisearch, S3 clients + health probes
│   │   ├── modules/health/health.routes.ts
│   │   ├── server.ts                 # Fastify app factory
│   │   └── index.ts                  # HTTP server + graceful shutdown
│   ├── worker/src/index.ts           # BullMQ queue consumer
│   └── web/src/app/
│       ├── layout.tsx                # Root layout
│       ├── globals.css               # Tailwind base styles
│       └── page.tsx                  # SSR health dashboard + Flipkart header
├── packages/shared/src/index.ts      # Shared Zod schemas & TypeScript contracts
├── docker-compose.yml
├── PROGRESS.md
└── package.json
```

---

## 6. Codebase Description

- `packages/shared/src/index.ts`: Single source of truth for `UserRole`, `OrderStatus`, `WidgetType`, `HealthResponse`, and `KartJobPayload`.
- `apps/api/src/lib/clients.ts`: Instantiates connection pools once and exposes `checkAllDependencies()` with per-service latency measurement (`ms`).
- `apps/api/src/common/middleware/errorHandler.ts`: Standardizes `400`, `401`, `403`, `404`, `409`, and `500` JSON responses.
- `apps/web/src/app/page.tsx`: Server Component fetching `http://localhost:4001/health` with `cache: "no-store"` so status is live on every refresh.

---

## 7. Definition of Done

- [x] `npm run infra:up` starts all 5 Docker containers cleanly.
- [x] `http://localhost:4001/health` returns `200 OK` with `"status": "ok"`.
- [x] `http://localhost:3000` displays all 4 green dependency cards.
- [x] GitHub Actions CI is green on `main`.
