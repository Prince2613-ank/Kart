# ADR-0001: Modular Monolith + 100% Free Open-Source Stack

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

Flipkart runs 1,000+ microservices across hybrid cloud infrastructure. For a solo/small-team engineer aiming to learn the entire SDLC with zero SaaS/cloud budget, deploying 1,000 services or paying for managed cloud tools creates operational friction without improving learning.

## Decision

1. **Modular Monolith + Async Worker:** Build `@kart/api` with cleanly separated domain modules (`auth`, `catalog`, `cart`, `orders`, `payments`, `seller`) and `@kart/worker` for asynchronous side effects.
2. **100% Open-Source Local Stack:**
   - **PostgreSQL** for ACID transactions & `JSONB` dynamic product specs.
   - **Valkey** (BSD-3-Clause fork of Redis) for caching, sessions, rate-limiting, locks, and BullMQ queues.
   - **Meilisearch** for typo-tolerant full-text search & faceted filtering.
   - **SeaweedFS** (Apache-2.0) for S3-compatible media/invoice storage.
   - **Mailpit** for zero-cost local SMTP email/OTP inspection.

## Consequences

- Zero monthly bills (`$0`).
- Every module can later be extracted into an independent service if needed.
- Developers practice real-world production patterns (cache-aside, `SELECT ... FOR UPDATE`, idempotency keys, async DLQs, presigned S3 URLs).
