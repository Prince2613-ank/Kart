# Contributing & Senior Engineering Workflow

This repository follows real-world senior engineering practices across Git branching, commit conventions, code structure, and automated CI checks.

---

## 1. Branching Strategy (Feature-Group Workflow)

Never commit directly to `main`. Use grouped, phase-aligned branches:

| Branch Pattern      | Purpose                                                                            | Merges Into              |
| :------------------ | :--------------------------------------------------------------------------------- | :----------------------- |
| `main`              | Always deployable, production-ready baseline                                       | Protected (PR + CI only) |
| `develop`           | Integration branch for combining finished feature groups                           | `main` (via release PR)  |
| `feat/<group-name>` | Feature-group branches (e.g. `feat/phase-1-auth-db`, `feat/phase-2-sdui-homepage`) | `develop` (or `main`)    |
| `fix/<issue-name>`  | Bug fixes (e.g. `fix/cart-merge-duplicate`)                                        | `develop` / `main`       |
| `docs/<topic>`      | ADRs, architecture docs, README updates                                            | `develop` / `main`       |
| `chore/<task>`      | CI, dependencies, tooling updates                                                  | `develop` / `main`       |

### Feature-Group Branches Planned for Kart

1. `feat/phase-1-auth-db` — PostgreSQL schema, seed data, OTP + JWT rotation + RBAC
2. `feat/phase-2-sdui-homepage` — MultiWidget homepage, Next.js SSR + Redux hydration
3. `feat/phase-3-search-cache` — Meilisearch indexing, faceted PLP, Valkey cache-aside
4. `feat/phase-4-pdp-cart` — PDP variants, pincode serviceability, guest-to-user cart merge
5. `feat/phase-5-checkout-payments` — Row-locked stock reservation, idempotency, mock gateway + HMAC webhooks
6. `feat/phase-6-worker-orders` — Gotenberg PDF invoices, Mailpit emails, order tracking
7. `feat/phase-7-seller-media` — Seller dashboard, direct-to-SeaweedFS presigned uploads
8. `feat/phase-8-observability-k6` — Playwright E2E, Prometheus/Grafana/Loki, k6 load tests

---

## 2. Conventional Commits (Enforced by Husky + Commitlint)

Every commit message must follow:

```text
<type>(<scope>): <short imperative summary>
```

Allowed scopes (`commitlint.config.mjs`):
`web`, `api`, `worker`, `shared`, `auth`, `catalog`, `search`, `cart`, `checkout`, `orders`, `payments`, `seller`, `infra`, `ci`, `docs`, `deps`, `repo`

Examples:

- `feat(auth): implement Valkey-backed OTP rate limiting and JWT refresh rotation`
- `fix(checkout): release reserved inventory on payment timeout`
- `docs(repo): add ADR-0001 for modular monolith and open-source stack`

---

## 3. Feature-Group Code Architecture (`apps/api`)

Every backend domain lives under `apps/api/src/modules/<feature>/` and follows strict layering:

```text
apps/api/src/modules/<feature>/
├── <feature>.schema.ts       # Zod request/response schemas
├── <feature>.routes.ts       # HTTP layer only (validation, status codes, calls service)
├── <feature>.service.ts      # Business logic, transactions, Valkey cache/locks
├── <feature>.repository.ts   # SQL queries only (no HTTP or Fastify imports)
└── <feature>.test.ts         # Unit / integration tests
```

Rules:

- Routes **never** write SQL directly.
- Repositories **never** import Fastify `req`/`reply`.
- Throw typed errors from `src/common/errors/AppError.ts`—the global error handler formats them consistently with `x-request-id`.
