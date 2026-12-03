# Kart — Phase-by-Phase Engineering Guides

Each file in `docs/phases/` is a standalone blueprint for building one complete vertical slice of the Flipkart clone (`Kart`), using **100% free, open-source tools**.

| Phase       | Guide                                                                        | Feature Branch                   | Core Stack Added                                                                                                    |
| :---------- | :--------------------------------------------------------------------------- | :------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| **Phase 0** | [phase-0-foundation.md](./phase-0-foundation.md)                             | `main` / `develop`               | Monorepo, Docker Compose (Postgres, Valkey, Meilisearch, SeaweedFS, Mailpit), Fastify, Next.js 15, BullMQ, CI/Husky |
| **Phase 1** | [phase-1-database-and-auth.md](./phase-1-database-and-auth.md)               | `feat/phase-1-auth-db`           | Drizzle ORM, PostgreSQL migrations & seed, Nodemailer + Mailpit, JWT (`jose`), Valkey OTP & refresh rotation        |
| **Phase 2** | [phase-2-sdui-homepage.md](./phase-2-sdui-homepage.md)                       | `feat/phase-2-sdui-homepage`     | Server-Driven UI (`MultiWidget`), Next.js SSR, Redux Toolkit, Tailwind CSS, Valkey page cache                       |
| **Phase 3** | [phase-3-search-and-caching.md](./phase-3-search-and-caching.md)             | `feat/phase-3-search-cache`      | Meilisearch indexing & facets, URL-synced PLP, Cache-Aside & invalidation                                           |
| **Phase 4** | [phase-4-pdp-and-cart.md](./phase-4-pdp-and-cart.md)                         | `feat/phase-4-pdp-cart`          | Variant matrix resolver, Pincode serviceability, Persistent Cart & guest merge                                      |
| **Phase 5** | [phase-5-checkout-and-payments.md](./phase-5-checkout-and-payments.md)       | `feat/phase-5-checkout-payments` | `Idempotency-Key`, Valkey lock + Postgres `SELECT FOR UPDATE`, Local Mock Payment Gateway + HMAC webhooks           |
| **Phase 6** | [phase-6-worker-and-orders.md](./phase-6-worker-and-orders.md)               | `feat/phase-6-worker-orders`     | BullMQ DLQ, Gotenberg HTML-to-PDF invoices, SeaweedFS presigned downloads, Order timeline                           |
| **Phase 7** | [phase-7-seller-and-media.md](./phase-7-seller-and-media.md)                 | `feat/phase-7-seller-media`      | Seller RBAC, Presigned S3 uploads, `imgproxy` WebP resizing, Auto Search/Cache sync                                 |
| **Phase 8** | [phase-8-testing-ci-observability.md](./phase-8-testing-ci-observability.md) | `feat/phase-8-observability-k6`  | Vitest, Playwright E2E, Prometheus, Grafana, Loki, OpenTelemetry, Grafana k6 load testing                           |
