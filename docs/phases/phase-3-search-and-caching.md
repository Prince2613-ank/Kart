# Phase 3: Full-Text Search, Faceted Filtering & Caching

- **Branch:** `feat/phase-3-search-cache`
- **Prerequisites:** Phase 2 complete

---

## 1. Requirements

- **Functional:**
  - Instant search bar with debounced (`250ms`) autocomplete suggestions + recent searches.
  - Product Listing Page (`/search?q=...`) with Flipkart's left sticky filter sidebar: Brand checkboxes, Price range slider, Customer Rating (`4★ & above`), Discount %, and _Kart Assured_ toggle.
  - Sort tabs: _Relevance_, _Popularity_, _Price — Low to High_, _Price — High to Low_, _Newest First_.
  - Pagination synced completely with URL query parameters.
- **Non-Functional:**
  - Search response time `< 50ms` with typo tolerance (`"iphne"` -> `"iPhone"`).
  - Zero SQL `LIKE '%...%'` queries on catalog tables.

---

## 2. Tech Stack Used

| Tool / Library                              | License      | About the Stack & Why Used                                                          | Flipkart Production Equivalent |
| :------------------------------------------ | :----------- | :---------------------------------------------------------------------------------- | :----------------------------- |
| **Meilisearch**                             | MIT          | Inverted-index search engine with typo tolerance, faceted counts, and ranking rules | Apache Solr / Elasticsearch    |
| **Valkey**                                  | BSD-3-Clause | Caches popular search responses & autocomplete prefix results                       | Aerospike / Redis              |
| **Next.js `useSearchParams` + `useRouter`** | MIT          | Keeps filter checkboxes, sort tabs, and page numbers shareable via URL              | React Router / Next URL state  |

---

## 3. How & Why It Works

1. **Why SQL `LIKE` Fails:** `WHERE title ILIKE '%iphone%'` forces a full table scan, cannot handle typos (`iphne`), and cannot compute facet counts (`Apple (18), Samsung (12)`) in 10ms. Meilisearch pre-builds an inverted index in memory/disk so facet filtering and typo matching happen in milliseconds.
2. **Search Indexing Pipeline:** Each searchable document represents a `product_variant` flattened with its product title, brand, category slug, selling price, discount %, rating, `is_assured`, and `in_stock` boolean.

---

## 4. Commands to Install & Run

```powershell
# Re-index all seeded PostgreSQL variants into Meilisearch
npm run search:reindex --workspace=@kart/api

# Test typo-tolerant search & facets directly
curl.exe -s "http://localhost:4001/api/v1/search?q=iphne&sort=price_asc"

# Test autocomplete suggestions
curl.exe -s "http://localhost:4001/api/v1/search/suggest?q=lap"
```

---

## 5. File & Folder Architecture

```text
apps/api/src/modules/search/
├── search.schema.ts              # Zod query validation (q, brand[], minPrice, maxPrice, rating, sort, page)
├── search.indexer.ts             # Configures Meilisearch index settings, filterableAttributes, sortableAttributes
├── search.service.ts             # Builds Meilisearch filter expressions + Valkey cache wrapper
└── search.routes.ts              # GET /api/v1/search & GET /api/v1/search/suggest

apps/web/src/
├── app/search/page.tsx           # SSR Product Listing Page (PLP)
└── components/search/
    ├── SearchAutocomplete.tsx    # Navbar debounced dropdown
    ├── FilterSidebar.tsx         # Sticky facet checkboxes & price filter
    ├── SortBar.tsx               # Relevance / Price / Newest tabs
    └── ProductCard.tsx           # Flipkart grid/list card with rating badge & discount %
```

---

## 6. Codebase Description

- `apps/api/src/modules/search/search.indexer.ts`: Sets `filterableAttributes` (`brand`, `categorySlug`, `sellingPricePaise`, `ratingAvg`, `isAssured`, `inStock`) and `sortableAttributes` (`sellingPricePaise`, `ratingAvg`, `createdAt`).
- `apps/api/src/modules/search/search.service.ts`: Converts URL filters into safe Meilisearch filter arrays and returns `{ hits, facetDistribution, totalHits, page, totalPages }`.
- `apps/web/src/components/search/FilterSidebar.tsx`: Updates URL query params cleanly (resetting `page=1` whenever a filter changes).

---

## 7. Definition of Done

- [ ] Searching `"samsng"` returns Samsung products with facet counts in `<50ms`.
- [ ] Selecting Brand + Price Range + Sort and refreshing the browser preserves exact results.
- [ ] Out-of-stock items show `"Currently Unavailable"` or sink below in-stock items.
