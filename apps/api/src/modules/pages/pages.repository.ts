import type { ProductCardSummary } from "@kart/shared";
import { inArray } from "drizzle-orm";
import { inventoryDb } from "../../db/client.js";
import { getMongoCollections } from "../../db/mongo.js";
import { inventory } from "../../db/schema/inventory.js";

export const pagesRepository = {
  async findActiveWidgetsBySlug(pageSlug: string) {
    const now = new Date();
    const { pageWidgets } = await getMongoCollections();
    const docs = await pageWidgets
      .find({
        pageSlug,
        isActive: true,
        $and: [
          { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
          { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
        ],
      })
      .sort({ position: 1 })
      .toArray();

    return docs.map((d) => ({ ...d, id: d._id }));
  },

  async findTopCategories() {
    const { categories } = await getMongoCollections();
    const docs = await categories.find({}).sort({ displayOrder: 1 }).toArray();
    return docs.map((c) => ({
      name: c.name,
      slug: c.slug,
      imageUrl: c.imageUrl,
    }));
  },

  async findProductCards(categorySlugs: string[], limit: number): Promise<ProductCardSummary[]> {
    const { categories, products, productVariants } = await getMongoCollections();

    const categoryDocs = await categories
      .find(categorySlugs.length > 0 ? { slug: { $in: categorySlugs } } : {})
      .toArray();
    if (categorySlugs.length > 0 && categoryDocs.length === 0) return [];

    const catMap = new Map(categoryDocs.map((c) => [c._id, c]));
    const productDocs = await products
      .find(categorySlugs.length > 0 ? { categoryId: { $in: categoryDocs.map((c) => c._id) } } : {})
      .sort({ ratingCount: -1 })
      .toArray();
    if (productDocs.length === 0) return [];

    const prodMap = new Map(productDocs.map((p) => [p._id, p]));
    const variants = await productVariants
      .find({ isActive: true, productId: { $in: productDocs.map((p) => p._id) } })
      .sort({ sellingPricePaise: 1 })
      .toArray();

    // Sort matching SQL order: product ratingCount DESC, variant sellingPricePaise ASC
    variants.sort((a, b) => {
      const pa = prodMap.get(a.productId);
      const pb = prodMap.get(b.productId);
      const rcDiff = (pb?.ratingCount ?? 0) - (pa?.ratingCount ?? 0);
      return rcDiff !== 0 ? rcDiff : a.sellingPricePaise - b.sellingPricePaise;
    });

    const sliced = variants.slice(0, limit);
    if (sliced.length === 0) return [];

    const invRows = await inventoryDb
      .select({ variantId: inventory.variantId, availableQty: inventory.availableQty })
      .from(inventory)
      .where(
        inArray(
          inventory.variantId,
          sliced.map((v) => v._id)
        )
      );
    const qtyMap = new Map(invRows.map((r) => [r.variantId, r.availableQty]));

    return sliced.map((v) => {
      const prod = prodMap.get(v.productId)!;
      const cat = catMap.get(prod.categoryId);
      const availableQty = qtyMap.get(v._id) ?? 0;
      const discountPercent =
        v.mrpPaise > 0
          ? Math.max(0, Math.round(((v.mrpPaise - v.sellingPricePaise) / v.mrpPaise) * 100))
          : 0;

      return {
        variantId: v._id,
        productId: prod._id,
        title: v.title,
        slug: v.slug,
        brand: prod.brand,
        categorySlug: cat?.slug ?? "electronics",
        mrpPaise: v.mrpPaise,
        sellingPricePaise: v.sellingPricePaise,
        discountPercent,
        imageUrl: v.images[0] ?? "/images/products/iph16-blk.jpg",
        ratingAvg: prod.ratingAvg,
        ratingCount: prod.ratingCount,
        isAssured: prod.isAssured,
        inStock: availableQty > 0,
      };
    });
  },
};
