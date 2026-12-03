# Kart — Flipkart Architecture Clone (Zero-Budget Open-Source Edition)

A production-grade e-commerce platform built step-by-step to master the complete Software Development Life Cycle (SDLC) using **100% free, open-source tools**.

## Stack

- **Web (`apps/web`):** Next.js 15 (SSR), React 19, TypeScript, Tailwind CSS
- **API / BFF (`apps/api`):** Fastify, TypeScript, Zod, PostgreSQL (`pg`), Valkey (`ioredis`), Meilisearch, SeaweedFS (`@aws-sdk/client-s3`)
- **Worker (`apps/worker`):** BullMQ + Valkey
- **Shared (`packages/shared`):** Shared TypeScript contracts & Zod schemas
- **Local Infrastructure (`docker-compose.yml`):** PostgreSQL 16, Valkey 8, Meilisearch v1.12, SeaweedFS (S3), Mailpit

## Quick Start

1. Ensure **Docker Desktop** is running.
2. Start infrastructure containers:
   ```bash
   npm run infra:up
   ```
3. Run the apps (in separate terminals):
   ```bash
   npm run dev:api
   npm run dev:worker
   npm run dev:web
   ```
4. Open:
   - Storefront: `http://localhost:3000`
   - API Health: `http://localhost:4001/health`
   - Meilisearch: `http://localhost:7700`
   - SeaweedFS S3 / Filer UI: `http://localhost:8333` / `http://localhost:8888`
   - Mailpit Inbox: `http://localhost:8025`

See [PROGRESS.md](./PROGRESS.md) to track where you left off, and [docs/phases/README.md](./docs/phases/README.md) for the detailed per-phase stack, install commands, file architecture, and requirements.
