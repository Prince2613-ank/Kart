# Phase 6: Async Event Worker, PDF Invoices & Order Tracking

- **Branch:** `feat/phase-6-worker-orders`
- **Prerequisites:** Phase 5 complete

---

## 1. Requirements

- **Functional:**
  - **My Orders (`/orders`) & Order Detail (`/orders/:id`):** Flipkart-style vertical/horizontal delivery progress bar (`Ordered -> Packed -> Shipped -> Out for Delivery -> Delivered`), item snapshots, shipping address, and **Download Tax Invoice (PDF)** button.
  - Cancel order before dispatch (restores stock + triggers refund state).
  - Automated GST Tax Invoice PDF generated in the background and stored in **SeaweedFS (S3)**.
  - Automated Order Confirmation email visible in **Mailpit**.
- **Non-Functional:**
  - Checkout response never waits on PDF rendering or SMTP email sending (`< 300ms`).
  - Failed background jobs retry with exponential backoff (e.g. `5s -> 25s -> 125s`) and move to a **Dead Letter Queue (DLQ)** after max attempts.

---

## 2. Tech Stack Used

| Tool / Library                                  | License    | About the Stack & Why Used                                                                    | Flipkart Production Equivalent                 |
| :---------------------------------------------- | :--------- | :-------------------------------------------------------------------------------------------- | :--------------------------------------------- |
| **Gotenberg (Docker)**                          | MIT        | Headless Chromium microservice converting clean HTML/CSS templates into PDF invoices via HTTP | Internal Invoice / Document Generation Service |
| **BullMQ + Valkey (DLQ)**                       | MIT        | Reliable async job processing with exponential retries and failed-job inspection              | Apache Kafka + Consumer DLQ                    |
| **SeaweedFS (`@aws-sdk/s3-request-presigner`)** | Apache-2.0 | Stores private PDFs and generates short-lived (5-min) presigned download URLs                 | AWS S3 presigned URLs                          |
| **Nodemailer + Mailpit**                        | MIT        | Renders & delivers order confirmation emails locally                                          | Notification Service (Email/SMS/WhatsApp)      |

---

## 3. How & Why It Works

1. **Why Gotenberg in a Worker:** Rendering PDFs with Chromium takes 300–800ms and significant RAM. Doing it inside `@kart/api` during checkout would block web users. Pushing `ORDER_CONFIRMED` to BullMQ keeps checkout fast and isolates heavy PDF work inside `@kart/worker`.
2. **Presigned S3 URLs (Security):** Invoices contain private customer addresses and GST details—they must **never** be in a public bucket. The API verifies `order.userId === req.user.id`, then generates a temporary signed SeaweedFS URL valid for 300 seconds.

---

## 4. Commands to Install & Run

```powershell
# Add Gotenberg to docker-compose.yml (MIT open-source HTML-to-PDF)
# Image: gotenberg/gotenberg:8 on port 3005:3000

# Install S3 presigner in API & Worker
npm install @aws-sdk/s3-request-presigner --workspace=@kart/api
npm install @aws-sdk/client-s3 --workspace=@kart/worker

# Start updated Docker stack + Worker
npm run infra:up
npm run dev:worker
```

---

## 5. File & Folder Architecture

```text
docker-compose.yml                # Add gotenberg service (gotenberg/gotenberg:8)

apps/worker/src/
├── templates/invoice.html.ts     # Flipkart-style GST Tax Invoice HTML/CSS template
├── handlers/
│   ├── orderConfirmed.ts         # Calls Gotenberg -> uploads PDF to SeaweedFS -> sends Mailpit email
│   └── syncSearchVariant.ts      # Updates Meilisearch stock count
└── queues/dlq.ts                 # Captures permanently failed jobs for inspection

apps/api/src/modules/orders/
├── orders.schema.ts
├── orders.repository.ts
├── orders.service.ts             # Order list, state transitions, cancel + stock restore, presigned invoice URL
└── orders.routes.ts              # GET /orders, GET /orders/:id, POST /orders/:id/cancel, GET /orders/:id/invoice

apps/web/src/app/orders/
├── page.tsx                      # Order history list
└── [id]/page.tsx                 # Live step progress bar + Download Invoice button
```

---

## 6. Codebase Description

- `apps/worker/src/handlers/orderConfirmed.ts`: Fetches order snapshot, posts HTML to Gotenberg (`POST http://localhost:3005/forms/chromium/convert/html`), uploads PDF buffer to `kart-invoices/<orderNumber>.pdf` in SeaweedFS, saves `invoice_key` on the order, and sends confirmation email via Mailpit.
- `apps/api/src/modules/orders/orders.service.ts`: Enforces ownership (`Forbidden` if another user requests an order) and handles cancellation inside a DB transaction.

---

## 7. Definition of Done

- [ ] Completing checkout returns immediately while PDF invoice + Mailpit email complete in `<2s` via `@kart/worker`.
- [ ] Clicking **Download Invoice** opens a valid GST PDF served via a temporary SeaweedFS presigned URL.
- [ ] Stopping Gotenberg temporarily causes BullMQ to retry with backoff rather than losing the job.
