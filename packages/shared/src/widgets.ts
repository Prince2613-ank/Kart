import { z } from "zod";

export const ProductCardSummarySchema = z.object({
  variantId: z.string().uuid(),
  productId: z.string().uuid(),
  title: z.string(),
  slug: z.string(),
  brand: z.string(),
  categorySlug: z.string(),
  mrpPaise: z.number().int().nonnegative(),
  sellingPricePaise: z.number().int().nonnegative(),
  discountPercent: z.number().int().min(0).max(100),
  imageUrl: z.string(),
  ratingAvg: z.string(),
  ratingCount: z.number().int().nonnegative(),
  isAssured: z.boolean(),
  inStock: z.boolean(),
});
export type ProductCardSummary = z.infer<typeof ProductCardSummarySchema>;

export const CategoryStripWidgetSchema = z.object({
  id: z.string().uuid(),
  position: z.number().int(),
  widgetType: z.literal("CATEGORY_STRIP"),
  title: z.string(),
  data: z.object({
    categories: z.array(
      z.object({
        name: z.string(),
        slug: z.string(),
        imageUrl: z.string().nullable().optional(),
      })
    ),
  }),
});

export const HeroCarouselWidgetSchema = z.object({
  id: z.string().uuid(),
  position: z.number().int(),
  widgetType: z.literal("HERO_CAROUSEL"),
  title: z.string(),
  data: z.object({
    banners: z.array(
      z.object({
        title: z.string(),
        subtitle: z.string(),
        href: z.string(),
        bg: z.string(),
        imageUrl: z.string().nullable().optional(),
        ctaText: z.string().optional(),
      })
    ),
  }),
});

export const DealsRowWidgetSchema = z.object({
  id: z.string().uuid(),
  position: z.number().int(),
  widgetType: z.literal("DEALS_ROW"),
  title: z.string(),
  data: z.object({
    viewAllHref: z.string().optional(),
    products: z.array(ProductCardSummarySchema),
  }),
});

export const Grid4x4WidgetSchema = z.object({
  id: z.string().uuid(),
  position: z.number().int(),
  widgetType: z.literal("GRID_4X4"),
  title: z.string(),
  data: z.object({
    viewAllHref: z.string().optional(),
    products: z.array(ProductCardSummarySchema),
  }),
});

export const BankOfferStripWidgetSchema = z.object({
  id: z.string().uuid(),
  position: z.number().int(),
  widgetType: z.literal("BANK_OFFER_STRIP"),
  title: z.string(),
  data: z.object({
    text: z.string(),
    badge: z.string().optional(),
  }),
});

export const PageWidgetSchema = z.discriminatedUnion("widgetType", [
  CategoryStripWidgetSchema,
  HeroCarouselWidgetSchema,
  DealsRowWidgetSchema,
  Grid4x4WidgetSchema,
  BankOfferStripWidgetSchema,
]);
export type PageWidget = z.infer<typeof PageWidgetSchema>;

export const PagePayloadSchema = z.object({
  pageSlug: z.string(),
  generatedAt: z.string(),
  widgets: z.array(PageWidgetSchema),
});
export type PagePayload = z.infer<typeof PagePayloadSchema>;
