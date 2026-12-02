# Kart — Senior Architecture Blueprint

## 1. Architectural Style: Modular Monolith + Async Worker
Kart uses a **Feature-Group Modular Monolith** (`@kart/api`) paired with an asynchronous event consumer (`@kart/worker`) and an SSR frontend (`@kart/web`).

### Why Modular Monolith?
* Clean domain boundaries (`auth`, `catalog`, `search`, `cart`, `checkout`, `orders`, `payments`, `seller`) with zero distributed-network overhead.
* Any domain can be extracted into a standalone microservice later by moving its `src/modules/<domain>/` folder.

---

## 2. Runtime Infrastructure (100% Free Open-Source)
* **PostgreSQL 16 (`localhost:5433`)**: ACID transactions, row-level locking (`SELECT ... FOR UPDATE`), `JSONB` product specs.
* **Valkey 8 (`localhost:6379`)**: BSD-3-Clause Redis drop-in for caching, OTPs, session rotation, distributed locks, and BullMQ queues.
* **Meilisearch v1.12 (`localhost:7700`)**: Sub-50ms typo-tolerant full-text search and faceted filtering.
* **SeaweedFS (`localhost:8333`)**: Apache-2.0 S3-compatible object storage for product images and PDF invoices.
* **Mailpit (`localhost:1025` / `8025`)**: Local SMTP server and web UI for OTP & transactional emails.

---

## 3. Request & Data-Flow Boundaries
1. **Sync Read Path (Fast):** Web SSR/Client -> API -> Valkey Cache / Meilisearch -> PostgreSQL fallback.
2. **Sync Write Path (Strict ACID):** Checkout -> Idempotency check -> Valkey short lock -> PostgreSQL `BEGIN ... SELECT FOR UPDATE ... COMMIT`.
3. **Async Side-Effects (Decoupled):** API enqueues BullMQ job -> `@kart/worker` generates PDFs, sends emails via Mailpit, and syncs stock updates to Meilisearch.

---

## 4. Quality & Governance Gates
* **Pre-commit (`husky` + `lint-staged`):** Auto-formats with Prettier and fixes lint issues with ESLint.
* **Commit-msg (`commitlint`):** Enforces Conventional Commits with domain scopes.
* **CI (`.github/workflows/ci.yml`):** Runs `format:check`, `lint`, `typecheck`, and `build` on every PR to `main` and `develop`.
