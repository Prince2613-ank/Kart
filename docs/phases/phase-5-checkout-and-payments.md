# Phase 5: Concurrency-Safe Checkout & Idempotent Payments

- **Branch:** `feat/phase-5-checkout-payments`
- **Prerequisites:** Phase 4 complete

---

## 1. Requirements

- **Functional:**
  - Flipkart 4-step accordion checkout (`/checkout`):
    1. `Login / Account`
    2. `Delivery Address` (saved addresses + add new address)
    3. `Order Summary` (items, quantities, GST/discount breakdown)
    4. `Payment Options` (UPI, Card, NetBanking via Mock Gateway, or Cash on Delivery)
  - Signed payment webhook handler (`/api/v1/payments/webhook`) confirming orders safely.
  - Automatic stock release if a `PAYMENT_PENDING` order expires after 15 minutes.
- **Non-Functional (Hard Backend Engineering):**
  - **Zero Overselling:** If `available_qty = 1` and 10 users click _Place Order_ simultaneously, **only 1 succeeds** and 9 receive `409 Conflict`.
  - **Idempotency:** Sending the same `Idempotency-Key` twice (double-click or mobile network retry) returns the exact same order without reserving stock or charging twice.
  - **Zero Paid Payment Accounts:** Uses a 100% free local **Mock Payment Gateway** simulating UPI/Card UI, failure scenarios, and HMAC-SHA256 webhooks.

---

## 2. Tech Stack Used

| Tool / Library                            | License      | About the Stack & Why Used                                                        | Flipkart Production Equivalent                |
| :---------------------------------------- | :----------- | :-------------------------------------------------------------------------------- | :-------------------------------------------- |
| **PostgreSQL `SELECT ... FOR UPDATE`**    | PostgreSQL   | Pessimistic row-level locking inside ACID transactions to prevent race conditions | MySQL (ALTAIR) / TiDB ACID transactions       |
| **Valkey Distributed Lock (`SET NX PX`)** | BSD-3-Clause | Fast short-lived mutex per `variant_id` before hitting DB row locks               | Redis / Aerospike flash-sale locks            |
| **Node `crypto.createHmac` (SHA-256)**    | Built-in     | Signs & verifies payment gateway webhooks identically to Razorpay/Stripe          | PayU / Axis Bank / Razorpay HMAC verification |
| **BullMQ Delayed Jobs**                   | MIT          | Schedules a 15-minute `EXPIRE_UNPAID_ORDER` check to release `reserved_qty`       | Kafka delayed/scheduled event timers          |

---

## 3. How & Why It Works

1. **Why Normal `if (stock > 0) update()` Fails:** Under concurrency, two requests both read `stock = 1` before either writes, leaving `stock = -1` (oversold!). Ordering `variant_id` locks consistently and running `SELECT available_qty FROM inventory WHERE variant_id = $1 FOR UPDATE` forces Request B to wait until Request A commits or rolls back.
2. **Order State Machine Enforcement:** `orders.service.ts` validates transitions using an explicit allowed-transitions map (`PAYMENT_PENDING -> CONFIRMED | CANCELLED`), rejecting illegal jumps.
3. **Mock Payment Gateway (`$0`):** Built directly as an isolated route/page (`/mock-gateway/pay/:paymentId`) with buttons for **Simulate UPI Success**, **Simulate Card Failure**, and **Simulate Duplicate Webhook** so you can test every real-world edge case offline!

---

## 4. Commands to Install & Run

```powershell
# No paid SDK required — uses Node built-in crypto + Drizzle transactions

# Test race condition: fire 10 parallel checkout requests for a SKU with stock=1
# (Script added in apps/api/src/scripts/test-concurrency.ts)
npm run test:concurrency --workspace=@kart/api

# Test webhook signature verification locally
curl.exe -X POST http://localhost:4001/api/v1/payments/webhook -H "x-kart-signature: ..."
```

---

## 5. File & Folder Architecture

```text
apps/api/src/modules/
├── checkout/
│   ├── checkout.schema.ts        # AddressId, PaymentMethod, Idempotency-Key header
│   ├── checkout.service.ts       # Idempotency check + Valkey lock + PG transaction FOR UPDATE
│   └── checkout.routes.ts        # POST /api/v1/checkout
└── payments/
    ├── payments.schema.ts
    ├── payments.service.ts       # HMAC verification + Order confirmation + BullMQ enqueue
    ├── payments.routes.ts        # POST /api/v1/payments/webhook
    └── mockGateway.routes.ts     # Free local payment simulator endpoints

apps/worker/src/handlers/
└── expireUnpaidOrder.ts          # Releases reserved_qty if unpaid after 15 mins

apps/web/src/app/
├── checkout/page.tsx             # 4-step Flipkart accordion checkout
└── mock-pay/[paymentId]/page.tsx # Interactive local UPI/Card simulator screen
```

---

## 6. Codebase Description

- `apps/api/src/modules/checkout/checkout.service.ts`: Acquires locks in sorted `variant_id` order (prevents deadlocks when a cart has multiple items!), reserves `available_qty -> reserved_qty`, creates `Order` + `Payment`, clears cart, and schedules a 15-min expiry job.
- `apps/api/src/modules/payments/payments.service.ts`: Verifies `HMAC-SHA256` with `crypto.timingSafeEqual`, checks if payment was already processed (webhook idempotency), commits `Order = CONFIRMED`, converts `reserved_qty`, and pushes `ORDER_CONFIRMED` to BullMQ.

---

## 7. Definition of Done

- [ ] 10 concurrent checkouts on `stock = 1` produce **1 confirmed order** and **9 `409 Conflict` errors**.
- [ ] Repeating the same `Idempotency-Key` returns the original order without double-deducting stock.
- [ ] Sending a tampered webhook signature returns `401 Unauthorized`.
- [ ] Cancelling or timing out a payment restores `available_qty` cleanly.
