import { z } from "zod";
import { ProductCardSummarySchema } from "./widgets.js";

export const SearchSortSchema = z.enum([
  "relevance",
  "popularity",
  "price_asc",
  "price_desc",
  "newest",
]);
export type SearchSort = z.infer<typeof SearchSortSchema>;

export const SearchQuerySchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  category: z.string().trim().max(80).optional(),
  brand: z.union([z.string(), z.array(z.string())]).optional(),
  minPrice: z.coerce.number().int().nonnegative().optional(),
  maxPrice: z.coerce.number().int().nonnegative().optional(),
  rating: z.coerce.number().min(1).max(5).optional(),
  assured: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .optional()
    .transform((v) => v === true || v === "true"),
  inStock: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .optional()
    .transform((v) => v === true || v === "true"),
  minDiscount: z.coerce.number().int().min(0).max(90).optional(),
  sort: SearchSortSchema.optional().default("relevance"),
  page: z.coerce.number().int().min(1).max(100).optional().default(1),
  limit: z.coerce.number().int().min(1).max(48).optional().default(16),
});
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

export const SearchResponseSchema = z.object({
  query: z.string(),
  hits: z.array(ProductCardSummarySchema),
  totalHits: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  totalPages: z.number().int().nonnegative(),
  processingTimeMs: z.number().nonnegative(),
  facets: z.object({
    brands: z.record(z.string(), z.number().int().nonnegative()),
    categories: z.record(z.string(), z.number().int().nonnegative()),
  }),
});
export type SearchResponse = z.infer<typeof SearchResponseSchema>;

export const SuggestItemSchema = z.object({
  variantId: z.string().uuid(),
  title: z.string(),
  slug: z.string(),
  brand: z.string(),
  categorySlug: z.string(),
  sellingPricePaise: z.number().int().nonnegative(),
  imageUrl: z.string(),
});
export type SuggestItem = z.infer<typeof SuggestItemSchema>;

export const SuggestResponseSchema = z.object({
  query: z.string(),
  suggestions: z.array(SuggestItemSchema),
});
export type SuggestResponse = z.infer<typeof SuggestResponseSchema>;
