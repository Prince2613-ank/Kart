# Phase 4: Product Detail Page (PDP), Pincode Check & Cart

- **Branch:** `feat/phase-4-pdp-cart`
- **Prerequisites:** Phase 3 complete

---

## 1. Requirements

- **Functional:**
  - Flipkart split-screen PDP (`/p/:slug`):
    - **Left sticky column:** Thumbnail strip, main image + hover zoom lens, `ADD TO CART` (amber `#FF9F00`) & `BUY NOW` (orange `#FB641B`) buttons.
    - **Right scrollable column:** Breadcrumbs, Title, Rating pill + review count, Special Price / MRP / `% off`, Available Bank Offers, **Pincode Serviceability Checker** (delivery ETA + COD eligibility), Variant selector (`Color`, `RAM / Storage`), Highlights, Seller badge, Specifications table (rendered from `JSONB`), and Ratings & Reviews breakdown.
  - Persistent Cart (`/cart`):
    - Guest users store items in `localStorage`; upon logging in, guest cart items automatically merge into PostgreSQL `cart_items`.
    - Quantity `+ / -`, `Remove`, `Save for Later`, and live server-calculated Price Details sidebar.
- **Non-Functional:**
  - Never trust prices sent from the browser—always recalculate totals server-side from `product_variants.selling_price_paise`.
  - Cache hot PDP payloads in Valkey (`product:<slug>`, invalidated on seller price/stock edit).

---

## 2. Tech Stack Used

| Tool / Library                  | License      | About the Stack & Why Used                                                 | Flipkart Production Equivalent |
| :------------------------------ | :----------- | :------------------------------------------------------------------------- | :----------------------------- |
| **PostgreSQL + Drizzle**        | Apache-2.0   | Fetches product + all variants + inventory + paginated reviews cleanly     | MySQL (ALTAIR) + Aerospike     |
| **Valkey**                      | BSD-3-Clause | Caches hot product detail responses & pincode serviceability lookup        | Aerospike + Redis              |
| **Redux Toolkit (`cartSlice`)** | MIT          | Optimistic quantity updates with instant rollback if stock is insufficient | Redux global cart state        |

---

## 3. How & Why It Works

1. **Variant Matrix Resolution:** A product like _iPhone 16_ has `(Color: Black/Blue) x (Storage: 128GB/256GB)`. The API returns all active variants + attribute options so clicking `256GB` switches SKU, price, images, and stock state without losing valid combinations.
2. **Guest-to-User Cart Merge:** When `POST /api/v1/cart/merge` runs right after OTP login, items are upserted into `cart_items` inside a DB transaction (capping quantity to available stock).

---

## 4. Commands to Install & Run

```powershell
# No extra paid packages needed — uses existing workspace stack!

# Test PDP endpoint & pincode serviceability
curl.exe -s "http://localhost:4001/api/v1/products/apple-iphone-16-black-128gb"
curl.exe -s "http://localhost:4001/api/v1/serviceability?pincode=560001&variantId=1"

# Start API & Web to test PDP + Cart interactively
npm run dev:api
npm run dev:web
```

---

## 5. File & Folder Architecture

```text
apps/api/src/modules/
├── catalog/
│   ├── catalog.schema.ts
│   ├── catalog.repository.ts     # Product + variants + reviews + pincode queries
│   ├── catalog.service.ts        # Valkey cache-aside + delivery ETA calculation
│   └── catalog.routes.ts         # GET /products/:slug, GET /serviceability, POST /reviews
└── cart/
    ├── cart.schema.ts            # AddItem, UpdateQty, MergeCart Zod schemas
    ├── cart.repository.ts
    ├── cart.service.ts           # Stock cap validation + server-side price summary
    └── cart.routes.ts            # GET/POST/PATCH/DELETE /api/v1/cart, POST /cart/merge

apps/web/src/
├── app/p/[slug]/page.tsx         # SSR Product Detail Page
├── app/cart/page.tsx             # Cart + Price Details page
└── components/pdp/
    ├── ImageGallery.tsx          # Sticky gallery + zoom lens
    ├── VariantSelector.tsx       # Color/RAM/Size picker
    ├── PincodeChecker.tsx        # 6-digit Indian pincode delivery check
    ├── SpecsTable.tsx            # Dynamic JSONB specification groups
    └── ReviewsSection.tsx        # Rating bars + paginated reviews
```

---

## 6. Codebase Description

- `apps/api/src/modules/catalog/catalog.service.ts`: Computes discount percentages, groups `JSONB` specs into Flipkart-style sections (_General_, _Display Features_, _Memory_), and estimates delivery date based on warehouse vs. customer pincode distance.
- `apps/api/src/modules/cart/cart.service.ts`: Ensures quantity never exceeds `inventory.available_qty` and rejects stale client prices.

---

## 7. Definition of Done

- [ ] Switching Color/Storage on `/p/:slug` updates SKU, price, and stock availability smoothly.
- [ ] Entering a valid vs. unserviceable pincode returns accurate delivery ETA and COD status.
- [ ] Adding items as a guest, logging in via OTP, and opening `/cart` merges items cleanly without duplicates.
