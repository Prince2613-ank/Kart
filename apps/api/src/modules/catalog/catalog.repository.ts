import { desc, eq, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import {
  categories,
  inventory,
  pincodeServiceability,
  products,
  productVariants,
  reviews,
  sellers,
  users,
} from "../../db/schema/index.js";

export const catalogRepository = {
  async findProductDetailBySlug(slug: string) {
    // Match by variant slug first, then fallback to base product slug
    const matchedVariant = await db
      .select({
        variantId: productVariants.id,
        productId: productVariants.productId,
      })
      .from(productVariants)
      .where(eq(productVariants.slug, slug))
      .limit(1);

    let productId = matchedVariant[0]?.productId;
    const activeVariantId = matchedVariant[0]?.variantId;

    if (!productId) {
      const matchedProduct = await db
        .select({ id: products.id })
        .from(products)
        .where(eq(products.slug, slug))
        .limit(1);
      productId = matchedProduct[0]?.id;
    }

    if (!productId) return null;

    const productRows = await db
      .select({
        id: products.id,
        brand: products.brand,
        title: products.title,
        slug: products.slug,
        description: products.description,
        highlights: products.highlights,
        specs: products.specs,
        ratingAvg: products.ratingAvg,
        ratingCount: products.ratingCount,
        isAssured: products.isAssured,
        categoryName: categories.name,
        categorySlug: categories.slug,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(eq(products.id, productId))
      .limit(1);

    const product = productRows[0];
    if (!product) return null;

    const variantRows = await db
      .select({
        variantId: productVariants.id,
        sku: productVariants.sku,
        title: productVariants.title,
        slug: productVariants.slug,
        attributes: productVariants.attributes,
        mrpPaise: productVariants.mrpPaise,
        sellingPricePaise: productVariants.sellingPricePaise,
        images: productVariants.images,
        isActive: productVariants.isActive,
        availableQty: inventory.availableQty,
        sellerId: sellers.id,
        sellerStoreName: sellers.storeName,
        sellerRatingAvg: sellers.ratingAvg,
        sellerIsVerified: sellers.isVerified,
      })
      .from(productVariants)
      .innerJoin(sellers, eq(productVariants.sellerId, sellers.id))
      .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
      .where(eq(productVariants.productId, productId));

    const activeVariants = variantRows.filter((v) => v.isActive);
    if (activeVariants.length === 0) return null;

    const reviewRows = await db
      .select({
        id: reviews.id,
        rating: reviews.rating,
        title: reviews.title,
        comment: reviews.comment,
        isVerifiedPurchase: reviews.isVerifiedPurchase,
        createdAt: reviews.createdAt,
        authorName: users.name,
        authorEmail: users.email,
      })
      .from(reviews)
      .innerJoin(users, eq(reviews.userId, users.id))
      .where(eq(reviews.productId, productId))
      .orderBy(desc(reviews.createdAt))
      .limit(20);

    return {
      product,
      activeVariantId: activeVariantId ?? activeVariants[0]!.variantId,
      variants: activeVariants,
      reviews: reviewRows,
    };
  },

  async findPincode(pincode: string) {
    return db.query.pincodeServiceability.findFirst({
      where: eq(pincodeServiceability.pincode, pincode),
    });
  },

  async createReview(
    productId: string,
    userId: string,
    input: { rating: number; title: string; comment: string }
  ) {
    return db.transaction(async (tx) => {
      const product = await tx.query.products.findFirst({
        where: eq(products.id, productId),
      });
      if (!product) return null;

      const [created] = await tx
        .insert(reviews)
        .values({
          productId,
          userId,
          rating: input.rating,
          title: input.title,
          comment: input.comment,
          isVerifiedPurchase: false,
        })
        .returning();

      const statsRows = await tx
        .select({
          avg: sql<string>`ROUND(AVG(${reviews.rating})::numeric, 2)::text`,
          cnt: sql<number>`COUNT(*)::int`,
        })
        .from(reviews)
        .where(eq(reviews.productId, productId));

      const stats = statsRows[0];
      if (stats) {
        await tx
          .update(products)
          .set({
            ratingAvg: stats.avg ?? "0.00",
            ratingCount: stats.cnt ?? 0,
            updatedAt: new Date(),
          })
          .where(eq(products.id, productId));
      }

      const variantSlugs = await tx
        .select({ slug: productVariants.slug })
        .from(productVariants)
        .where(eq(productVariants.productId, productId));

      return {
        review: created!,
        slugsToInvalidate: [product.slug, ...variantSlugs.map((v) => v.slug)],
      };
    });
  },
};
