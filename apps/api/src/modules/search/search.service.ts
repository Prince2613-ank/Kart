import crypto from "node:crypto";
import type { SearchQuery, SearchResponse, SuggestResponse } from "@kart/shared";
import { recordAnalyticsEvent } from "../../db/clickhouse.js";
import { meili, valkey } from "../../lib/clients.js";
import { SEARCH_CACHE_VERSION_KEY, SEARCH_INDEX_NAME } from "./search.indexer.js";
import type { SearchDocument } from "./search.repository.js";

const SEARCH_CACHE_TTL_SECONDS = 60;

function escapeFilterValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function buildFilters(query: SearchQuery): string[] {
  const filters: string[] = [];

  if (query.category) {
    filters.push(`categorySlug = "${escapeFilterValue(query.category)}"`);
  }

  const brands = Array.isArray(query.brand) ? query.brand : query.brand ? [query.brand] : [];
  if (brands.length > 0) {
    const brandExpr = brands.map((b) => `brand = "${escapeFilterValue(b)}"`).join(" OR ");
    filters.push(`(${brandExpr})`);
  }

  if (typeof query.minPrice === "number") {
    filters.push(`sellingPricePaise >= ${query.minPrice * 100}`);
  }
  if (typeof query.maxPrice === "number") {
    filters.push(`sellingPricePaise <= ${query.maxPrice * 100}`);
  }
  if (typeof query.rating === "number") {
    filters.push(`ratingNumber >= ${query.rating}`);
  }
  if (query.assured) {
    filters.push("isAssured = true");
  }
  if (query.inStock) {
    filters.push("inStock = true");
  }
  if (typeof query.minDiscount === "number" && query.minDiscount > 0) {
    filters.push(`discountPercent >= ${query.minDiscount}`);
  }

  return filters;
}

function buildSort(sort: SearchQuery["sort"]): string[] {
  switch (sort) {
    case "popularity":
      return ["inStock:desc", "ratingCount:desc"];
    case "price_asc":
      return ["inStock:desc", "sellingPricePaise:asc"];
    case "price_desc":
      return ["inStock:desc", "sellingPricePaise:desc"];
    case "newest":
      return ["inStock:desc", "createdAtTs:desc"];
    case "relevance":
    default:
      return ["inStock:desc"];
  }
}

async function getCacheVersion(): Promise<string> {
  if (valkey.status === "wait") await valkey.connect();
  return (await valkey.get(SEARCH_CACHE_VERSION_KEY)) ?? "1";
}

export const searchService = {
  async search(query: SearchQuery): Promise<{ data: SearchResponse; cacheHit: boolean }> {
    const version = await getCacheVersion();
    const hash = crypto.createHash("sha1").update(JSON.stringify(query)).digest("hex").slice(0, 16);
    const cacheKey = `search:v${version}:${hash}`;

    const cached = await valkey.get(cacheKey);
    if (cached) {
      return {
        data: JSON.parse(cached) as SearchResponse,
        cacheHit: true,
      };
    }

    const index = meili.index<SearchDocument>(SEARCH_INDEX_NAME);
    const filters = buildFilters(query);
    const sort = buildSort(query.sort);
    const offset = (query.page - 1) * query.limit;

    const result = await index.search(query.q, {
      filter: filters.length > 0 ? filters : undefined,
      sort,
      facets: ["brand", "categorySlug"],
      offset,
      limit: query.limit,
    });

    const totalHits = result.estimatedTotalHits ?? result.hits.length;
    if (query.q.trim().length > 0) {
      void recordAnalyticsEvent({ eventType: "SEARCH_PERFORMED", query: query.q.trim() });
    }
    const totalPages = Math.max(1, Math.ceil(totalHits / query.limit));

    const data: SearchResponse = {
      query: query.q,
      hits: result.hits.map((h) => ({
        variantId: h.variantId,
        productId: h.productId,
        title: h.title,
        slug: h.slug,
        brand: h.brand,
        categorySlug: h.categorySlug,
        mrpPaise: h.mrpPaise,
        sellingPricePaise: h.sellingPricePaise,
        discountPercent: h.discountPercent,
        imageUrl: h.imageUrl,
        ratingAvg: h.ratingAvg,
        ratingCount: h.ratingCount,
        isAssured: h.isAssured,
        inStock: h.inStock,
      })),
      totalHits,
      page: query.page,
      totalPages,
      processingTimeMs: result.processingTimeMs,
      facets: {
        brands: result.facetDistribution?.brand ?? {},
        categories: result.facetDistribution?.categorySlug ?? {},
      },
    };

    await valkey.set(cacheKey, JSON.stringify(data), "EX", SEARCH_CACHE_TTL_SECONDS);

    return { data, cacheHit: false };
  },

  async suggest(q: string): Promise<{ data: SuggestResponse; cacheHit: boolean }> {
    const trimmed = q.trim();
    if (!trimmed) {
      return { data: { query: "", suggestions: [] }, cacheHit: false };
    }

    const version = await getCacheVersion();
    const cacheKey = `suggest:v${version}:${trimmed.toLowerCase()}`;
    const cached = await valkey.get(cacheKey);
    if (cached) {
      return { data: JSON.parse(cached) as SuggestResponse, cacheHit: true };
    }

    const index = meili.index<SearchDocument>(SEARCH_INDEX_NAME);
    const result = await index.search(trimmed, {
      limit: 6,
      sort: ["inStock:desc", "ratingCount:desc"],
    });

    const data: SuggestResponse = {
      query: trimmed,
      suggestions: result.hits.map((h) => ({
        variantId: h.variantId,
        title: h.title,
        slug: h.slug,
        brand: h.brand,
        categorySlug: h.categorySlug,
        sellingPricePaise: h.sellingPricePaise,
        imageUrl: h.imageUrl,
      })),
    };

    await valkey.set(cacheKey, JSON.stringify(data), "EX", SEARCH_CACHE_TTL_SECONDS);
    return { data, cacheHit: false };
  },
};
