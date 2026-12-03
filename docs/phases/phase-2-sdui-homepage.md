# Phase 2: Server-Driven UI Homepage & Design System

- **Branch:** `feat/phase-2-sdui-homepage`
- **Prerequisites:** Phase 1 complete (`page_widgets` and catalog seeded)

---

## 1. Requirements

- **Functional:**
  - Flipkart-faithful visual design: sticky blue header (`#2874F0`), category icon strip, hero carousel, "Best of Electronics" / "Deals of the Day" horizontal rows, 4x4 grid widgets, and footer.
  - Server-Driven UI (SDUI): Homepage layout and widget order come from `GET /api/v1/pages/home` (stored in `page_widgets` table), not hardcoded JSX.
  - Global Redux store hydrated from Next.js Server-Side Rendering (SSR) with zero flicker.
- **Non-Functional:**
  - SSR HTML renders product titles/prices for SEO and instant First Contentful Paint (`FCP`).
  - Valkey caches `/pages/home` JSON (TTL 60s) to offload PostgreSQL reads.

---

## 2. Tech Stack Used

| Tool / Library                  | License | About the Stack & Why Used                                                    | Flipkart Production Equivalent           |
| :------------------------------ | :------ | :---------------------------------------------------------------------------- | :--------------------------------------- |
| **Next.js 15 App Router (SSR)** | MIT     | Renders React pages on Node server before shipping HTML                       | Node.js SSR + React Hydration            |
| **Redux Toolkit + React-Redux** | MIT     | Predictable global client state (user session, cart badge, active modals)     | Redux (`window.__PRELOADED_STATE__`)     |
| **Tailwind CSS**                | MIT     | Utility-first styling matching Flipkart colors, spacing, and 2px card borders | Custom Flipkart CSS / StyleX-like tokens |
| **`embla-carousel-react`**      | MIT     | Lightweight, touch-friendly banner & product row carousel                     | Custom virtualized carousel              |
| **`lucide-react`**              | ISC     | Crisp UI icons (search, cart, star, chevron, verified shield)                 | Custom SVG icon sprite                   |

---

## 3. How & Why It Works

- **MultiWidget Pattern:** Flipkart launches Big Billion Days pages without redeploying frontend code because the backend returns an ordered list of `{ type, title, items, layout }` objects. Your `<WidgetRenderer />` loops over that array and maps `widget.type` to React components (`HERO_CAROUSEL`, `DEALS_ROW`, `GRID_4X4`, `BANK_OFFER_STRIP`).
- **Cache-Aside on Valkey:** `PagesService` checks `valkey.get("page:home")`. On cache miss, it queries PostgreSQL, saves the JSON in Valkey with `EX 60`, and returns it.

---

## 4. Commands to Install & Run

```powershell
# Install frontend UI & state packages
npm install @reduxjs/toolkit react-redux embla-carousel-react lucide-react --workspace=@kart/web

# Verify SSR output returns actual product HTML (not an empty div)
curl.exe -s http://localhost:3000 | Select-String "Best of Electronics"

# Verify Valkey cache hit (2nd call latency drops significantly)
curl.exe -i http://localhost:4001/api/v1/pages/home
```

---

## 5. File & Folder Architecture

```text
packages/shared/src/
└── widgets.ts                    # Zod schemas for MultiWidget payload types

apps/api/src/modules/pages/
├── pages.schema.ts
├── pages.repository.ts           # Queries page_widgets + joined product summaries
├── pages.service.ts              # Valkey cache-aside + active window filtering
└── pages.routes.ts               # GET /api/v1/pages/:slug

apps/web/src/
├── store/
│   ├── store.ts                  # Redux Toolkit store factory (SSR-safe per request)
│   ├── slices/authSlice.ts       # User profile & login modal state
│   ├── slices/cartSlice.ts       # Cart item count & summary
│   └── StoreProvider.tsx         # Hydrates client Redux state
├── components/
│   ├── layout/Navbar.tsx         # Sticky Flipkart blue header + search bar + dropdowns
│   ├── layout/CategoryStrip.tsx  # Top horizontal category bar with icons
│   ├── layout/Footer.tsx         # Flipkart dark footer
│   └── widgets/
│       ├── WidgetRenderer.tsx    # Maps widget.type -> React component
│       ├── HeroCarousel.tsx
│       ├── DealsRow.tsx
│       └── GridFourByFour.tsx
└── app/page.tsx                  # SSR homepage fetching /api/v1/pages/home
```

---

## 6. Codebase Description

- `packages/shared/src/widgets.ts`: Discriminated union schema ensuring backend widget payloads always match what `<WidgetRenderer />` expects.
- `apps/web/src/store/store.ts`: Creates a fresh Redux store per SSR request (preventing cross-user state leaks on the server).
- `apps/web/src/components/widgets/WidgetRenderer.tsx`: Pure switch/dictionary renderer supporting unknown widget types gracefully (skips without crashing the page).

---

## 7. Definition of Done

- [ ] Reordering rows in `page_widgets` table updates homepage section order after cache expiry with zero frontend edits.
- [ ] Viewing page source (`Ctrl+U` on `http://localhost:3000`) shows full server-rendered HTML product cards.
- [ ] Mobile (`375px`) and Desktop (`1280px+`) layouts render cleanly without horizontal overflow.
