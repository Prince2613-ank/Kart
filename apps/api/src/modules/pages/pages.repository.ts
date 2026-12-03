import type { ProductCardSummary } from "@kart/shared";
import { and, asc, desc, eq, gt, inArray, isNull, lte, or } from "drizzle-orm";
import { db } from "../../db/client.js";
import {
  categories,
  inventory,
  pageWidgets,
  products,
  productVariants,
} from "../../db/schema/index.js";

export const pagesRepository = {
  async findActiveWidgetsBySlug(pageSlug: string) {
    const now = new Date();
    return db
      .select()
      .from(pageWidgets)
      .where(
        and(
          eq(pageWidgets.pageSlug, pageSlug),
          eq(pageWidgets.isActive, true),
          or(isNull(pageWidgets.startsAt), lte(pageWidgets.startsAt, now)),
          or(isNull(pageWidgets.endsAt), gt(pageWidgets.endsAt, now))
        )
      )
      .orderBy(asc(pageWidgets.position));
  },

  async findTopCategories() {
    return db
      .select({
        name: categories.name,
        slug: categories.slug,
        imageUrl: categories.imageUrl,
      })
      .from(categories)
      .orderBy(asc(categories.displayOrder));
  },

  async findProductCards(categorySlugs: string[], limit: number): Promise<ProductCardSummary[]> {
    const conditions = [eq(productVariants.isActive, true)];
    if (categorySlugs.length > 0) {
      conditions.push(inArray(categories.slug, categorySlugs));
    }

    const rows = await db
      .select({
        variantId: productVariants.id,
        productId: products.id,
        title: productVariants.title,
        slug: productVariants.slug,
        brand: products.brand,
        categorySlug: categories.slug,
        mrpPaise: productVariants.mrpPaise,
        sellingPricePaise: productVariants.sellingPricePaise,
        images: productVariants.images,
        ratingAvg: products.ratingAvg,
        ratingCount: products.ratingCount,
        isAssured: products.isAssured,
        availableQty: inventory.availableQty,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
      .where(and(...conditions))
      .orderBy(desc(products.ratingCount), asc(productVariants.sellingPricePaise))
      .limit(limit);

    return rows.map((row) => {
      const discountPercent =
        row.mrpPaise > 0
          ? Math.max(0, Math.round(((row.mrpPaise - row.sellingPricePaise) / row.mrpPaise) * 100))
          : 0;

      return {
        variantId: row.variantId,
        productId: row.productId,
        title: row.title,
        slug: row.slug,
        brand: row.brand,
        categorySlug: row.categorySlug,
        mrpPaise: row.mrpPaise,
        sellingPricePaise: row.sellingPricePaise,
        discountPercent,
        imageUrl: row.images[0] ?? "https://placehold.co/400x400/png?text=Kart",
        ratingAvg: row.ratingAvg,
        ratingCount: row.ratingCount,
        isAssured: row.isAssured,
        inStock: (row.availableQty ?? 0) > 0,
      };
    });
  },
};
