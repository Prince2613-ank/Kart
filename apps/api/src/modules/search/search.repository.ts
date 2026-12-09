import { inArray } from "drizzle-orm";
import { inventoryDb } from "../../db/client.js";
import {
  getMongoCollections,
  type CategoryDoc,
  type ProductDoc,
  type ProductVariantDoc,
} from "../../db/mongo.js";
import { inventory } from "../../db/schema/inventory.js";

export interface SearchDocument {
  variantId: string;
  productId: string;
  sku: string;
  title: string;
  slug: string;
  brand: string;
  categorySlug: string;
  categoryName: string;
  description: string;
  attributesText: string;
  mrpPaise: number;
  sellingPricePaise: number;
  discountPercent: number;
  imageUrl: string;
  ratingAvg: string;
  ratingNumber: number;
  ratingCount: number;
  isAssured: boolean;
  inStock: boolean;
  createdAtTs: number;
}

function mapToDoc(
  v: ProductVariantDoc,
  p: ProductDoc,
  c: CategoryDoc,
  availableQty: number
): SearchDocument {
  const discountPercent =
    v.mrpPaise > 0
      ? Math.max(0, Math.round(((v.mrpPaise - v.sellingPricePaise) / v.mrpPaise) * 100))
      : 0;

  return {
    variantId: v._id,
    productId: p._id,
    sku: v.sku,
    title: v.title,
    slug: v.slug,
    brand: p.brand,
    categorySlug: c.slug,
    categoryName: c.name,
    description: p.description,
    attributesText: Object.entries(v.attributes ?? {})
      .map(([k, val]) => `${k} ${val}`)
      .join(" "),
    mrpPaise: v.mrpPaise,
    sellingPricePaise: v.sellingPricePaise,
    discountPercent,
    imageUrl: v.images[0] ?? "https://placehold.co/400x400/png?text=Kart",
    ratingAvg: p.ratingAvg,
    ratingNumber: Number(p.ratingAvg),
    ratingCount: p.ratingCount,
    isAssured: p.isAssured,
    inStock: availableQty > 0,
    createdAtTs: Math.floor(v.createdAt.getTime() / 1000),
  };
}

export const searchRepository = {
  async findAllActiveForIndexing(): Promise<SearchDocument[]> {
    const { categories, products, productVariants } = await getMongoCollections();
    const [variantDocs, productDocs, categoryDocs, invRows] = await Promise.all([
      productVariants.find({ isActive: true }).toArray(),
      products.find({}).toArray(),
      categories.find({}).toArray(),
      inventoryDb.select().from(inventory),
    ]);

    const prodMap = new Map(productDocs.map((p) => [p._id, p]));
    const catMap = new Map(categoryDocs.map((c) => [c._id, c]));
    const qtyMap = new Map(invRows.map((r) => [r.variantId, r.availableQty]));

    const docs: SearchDocument[] = [];
    for (const v of variantDocs) {
      const p = prodMap.get(v.productId);
      if (!p) continue;
      const c = catMap.get(p.categoryId);
      if (!c) continue;
      docs.push(mapToDoc(v, p, c, qtyMap.get(v._id) ?? 0));
    }
    return docs;
  },

  async findVariantForIndexing(variantId: string): Promise<SearchDocument | null> {
    const { categories, products, productVariants } = await getMongoCollections();
    const variant = await productVariants.findOne({ _id: variantId });
    if (!variant) return null;

    const product = await products.findOne({ _id: variant.productId });
    if (!product) return null;

    const [category, invRows] = await Promise.all([
      categories.findOne({ _id: product.categoryId }),
      inventoryDb
        .select({ availableQty: inventory.availableQty })
        .from(inventory)
        .where(inArray(inventory.variantId, [variantId])),
    ]);
    if (!category) return null;

    return mapToDoc(variant, product, category, invRows[0]?.availableQty ?? 0);
  },
};
