import { eq } from "drizzle-orm";
import { db } from "../../db/client.js";
import { categories, inventory, products, productVariants } from "../../db/schema/index.js";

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

function mapRowToDoc(row: {
  variantId: string;
  productId: string;
  sku: string;
  title: string;
  slug: string;
  brand: string;
  categorySlug: string;
  categoryName: string;
  description: string;
  attributes: Record<string, string>;
  mrpPaise: number;
  sellingPricePaise: number;
  images: string[];
  ratingAvg: string;
  ratingCount: number;
  isAssured: boolean;
  availableQty: number | null;
  createdAt: Date;
}): SearchDocument {
  const discountPercent =
    row.mrpPaise > 0
      ? Math.max(0, Math.round(((row.mrpPaise - row.sellingPricePaise) / row.mrpPaise) * 100))
      : 0;

  return {
    variantId: row.variantId,
    productId: row.productId,
    sku: row.sku,
    title: row.title,
    slug: row.slug,
    brand: row.brand,
    categorySlug: row.categorySlug,
    categoryName: row.categoryName,
    description: row.description,
    attributesText: Object.entries(row.attributes)
      .map(([k, v]) => `${k} ${v}`)
      .join(" "),
    mrpPaise: row.mrpPaise,
    sellingPricePaise: row.sellingPricePaise,
    discountPercent,
    imageUrl: row.images[0] ?? "https://placehold.co/400x400/png?text=Kart",
    ratingAvg: row.ratingAvg,
    ratingNumber: Number(row.ratingAvg),
    ratingCount: row.ratingCount,
    isAssured: row.isAssured,
    inStock: (row.availableQty ?? 0) > 0,
    createdAtTs: Math.floor(row.createdAt.getTime() / 1000),
  };
}

function baseSearchSelect() {
  return db
    .select({
      variantId: productVariants.id,
      productId: products.id,
      sku: productVariants.sku,
      title: productVariants.title,
      slug: productVariants.slug,
      brand: products.brand,
      categorySlug: categories.slug,
      categoryName: categories.name,
      description: products.description,
      attributes: productVariants.attributes,
      mrpPaise: productVariants.mrpPaise,
      sellingPricePaise: productVariants.sellingPricePaise,
      images: productVariants.images,
      ratingAvg: products.ratingAvg,
      ratingCount: products.ratingCount,
      isAssured: products.isAssured,
      availableQty: inventory.availableQty,
      createdAt: productVariants.createdAt,
    })
    .from(productVariants)
    .innerJoin(products, eq(productVariants.productId, products.id))
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .leftJoin(inventory, eq(inventory.variantId, productVariants.id));
}

export const searchRepository = {
  async findAllActiveForIndexing(): Promise<SearchDocument[]> {
    const rows = await baseSearchSelect().where(eq(productVariants.isActive, true));
    return rows.map(mapRowToDoc);
  },

  async findVariantForIndexing(variantId: string): Promise<SearchDocument | null> {
    const rows = await baseSearchSelect().where(eq(productVariants.id, variantId));
    const row = rows[0];
    if (!row) return null;
    return mapRowToDoc(row);
  },
};
