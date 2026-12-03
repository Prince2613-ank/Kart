# Phase 7: Seller Portal & Media Upload Pipeline

- **Branch:** `feat/phase-7-seller-media`
- **Prerequisites:** Phase 6 complete

---

## 1. Requirements

- **Functional:**
  - Protected `/seller` dashboard (accessible only to `SELLER` / `ADMIN` roles):
    - Create new Products & SKUs with dynamic `JSONB` specifications and variant attributes.
    - Upload multiple product images directly from the browser to **SeaweedFS**.
    - Edit SKU price/stock and advance order fulfillment (`CONFIRMED -> PACKED -> SHIPPED -> DELIVERED`).
  - Real-time catalog consistency: Editing a product price or stock automatically invalidates Valkey cache and re-indexes Meilisearch.
- **Non-Functional:**
  - **Direct-to-Object-Storage Uploads:** Images must never pass through the Node API server memory—use **presigned PUT URLs**.
  - **Multi-Tenant Authorization (Prevent IDOR):** Seller A must never be able to view or edit Seller B's products or orders.
  - Optimize images on the fly (WebP/AVIF resizing) using **imgproxy** (100% free MIT open-source).

---

## 2. Tech Stack Used

| Tool / Library                     | License    | About the Stack & Why Used                                                                 | Flipkart Production Equivalent    |
| :--------------------------------- | :--------- | :----------------------------------------------------------------------------------------- | :-------------------------------- |
| **SeaweedFS Presigned PUT URLs**   | Apache-2.0 | Browser uploads images directly to S3 storage with MIME/size validation                    | AWS S3 direct upload pipeline     |
| **`imgproxy` (Docker)**            | MIT        | Resizes, crops, and converts uploaded product images to WebP/AVIF on the fly               | Akamai Image Manager / Cloudinary |
| **BullMQ (`SYNC_SEARCH_VARIANT`)** | MIT        | Keeps Meilisearch search index synced asynchronously whenever a seller updates stock/price | Aesop CDC + Kafka -> Solr/ES      |

---

## 3. How & Why It Works

1. **Why Presigned URLs Matter:** If 100 sellers upload 5MB images through Fastify, Node memory spikes and blocks requests. Instead:
   - Browser calls `POST /api/v1/seller/media/presign` (Fastify returns a 60-second signed SeaweedFS PUT URL).
   - Browser `PUT`s the file straight to SeaweedFS (`localhost:8333`).
   - Browser saves the returned `objectKey` in the product form.
2. **Preventing IDOR (Insecure Direct Object Reference):** Every seller repository query includes `AND seller_id = $currentSellerId`.

---

## 4. Commands to Install & Run

```powershell
# Add imgproxy service to docker-compose.yml (darthsim/imgproxy:latest, port 8080)
npm run infra:up

# Test presigned upload URL generation
curl.exe -X POST http://localhost:4001/api/v1/seller/media/presign -H "Authorization: Bearer <SELLER_JWT>"
```

---

## 5. File & Folder Architecture

```text
docker-compose.yml                # Add imgproxy service (darthsim/imgproxy:latest)

apps/api/src/modules/seller/
├── seller.schema.ts              # CreateProduct, UpdateVariantStock, PresignUpload schemas
├── seller.repository.ts          # Scoped strictly by seller_id
├── seller.service.ts             # Presigned PUT URLs + Valkey DEL + BullMQ SearchSync enqueue
└── seller.routes.ts              # /api/v1/seller/* (protected by requireRole('SELLER'))

apps/web/src/app/seller/
├── page.tsx                      # Seller overview (total orders, low stock alerts)
├── products/page.tsx             # Product + variant creator with direct S3 image uploader
└── orders/page.tsx               # Fulfillment queue (Pack / Ship actions)
```

---

## 6. Codebase Description

- `apps/api/src/modules/seller/seller.service.ts`: Enforces allowed MIME types (`image/jpeg`, `image/png`, `image/webp`) before generating presigned URLs, invalidates `product:<slug>` in Valkey on updates, and queues `SYNC_SEARCH_VARIANT`.
- `apps/web/src/app/seller/products/page.tsx`: Uploads selected files directly via `fetch(presignedUrl, { method: 'PUT', body: file })` and renders resized thumbnails via `imgproxy`.

---

## 7. Definition of Done

- [ ] A seller creates a product with images, and it appears in Meilisearch results within 2 seconds.
- [ ] Images are served resized/optimized via `imgproxy` (`WebP`).
- [ ] Attempting to edit another seller's variant ID returns `403` or `404`.
- [ ] Advancing an order to `SHIPPED` immediately reflects on the customer's `/orders/:id` timeline.
