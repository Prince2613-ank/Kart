import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import {
  categories,
  inventory,
  pincodeServiceability,
  productQuestions,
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

    const [reviewRows, questionRows, similarRows] = await Promise.all([
      db
        .select({
          id: reviews.id,
          rating: reviews.rating,
          title: reviews.title,
          comment: reviews.comment,
          isVerifiedPurchase: reviews.isVerifiedPurchase,
          helpfulCount: reviews.helpfulCount,
          createdAt: reviews.createdAt,
          authorName: users.name,
          authorEmail: users.email,
        })
        .from(reviews)
        .innerJoin(users, eq(reviews.userId, users.id))
        .where(eq(reviews.productId, productId))
        .orderBy(desc(reviews.createdAt))
        .limit(20),
      db
        .select({
          id: productQuestions.id,
          question: productQuestions.question,
          answer: productQuestions.answer,
          answeredByName: productQuestions.answeredByName,
          helpfulCount: productQuestions.helpfulCount,
          createdAt: productQuestions.createdAt,
          answeredAt: productQuestions.answeredAt,
          authorName: users.name,
          authorEmail: users.email,
        })
        .from(productQuestions)
        .innerJoin(users, eq(productQuestions.userId, users.id))
        .where(eq(productQuestions.productId, productId))
        .orderBy(desc(productQuestions.helpfulCount), desc(productQuestions.createdAt))
        .limit(15),
      db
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
        .where(and(eq(productVariants.isActive, true), ne(products.id, productId)))
        .orderBy(
          sql`CASE WHEN ${categories.slug} = ${product.categorySlug} THEN 0 ELSE 1 END`,
          desc(products.ratingCount)
        )
        .limit(4),
    ]);

    return {
      product,
      activeVariantId: activeVariantId ?? activeVariants[0]!.variantId,
      variants: activeVariants,
      reviews: reviewRows,
      questions: questionRows,
      similarRows,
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

  async incrementReviewHelpful(reviewId: string) {
    const [updated] = await db
      .update(reviews)
      .set({ helpfulCount: sql`${reviews.helpfulCount} + 1` })
      .where(eq(reviews.id, reviewId))
      .returning();
    if (!updated) return null;

    const prod = await db.query.products.findFirst({ where: eq(products.id, updated.productId) });
    const varSlugs = await db
      .select({ slug: productVariants.slug })
      .from(productVariants)
      .where(eq(productVariants.productId, updated.productId));

    return {
      reviewId: updated.id,
      helpfulCount: updated.helpfulCount,
      slugsToInvalidate: [prod?.slug ?? "", ...varSlugs.map((v) => v.slug)].filter(Boolean),
    };
  },

  async createQuestion(productId: string, userId: string, questionText: string) {
    const prod = await db.query.products.findFirst({ where: eq(products.id, productId) });
    if (!prod) return null;

    const [created] = await db
      .insert(productQuestions)
      .values({ productId, userId, question: questionText })
      .returning();

    const varSlugs = await db
      .select({ slug: productVariants.slug })
      .from(productVariants)
      .where(eq(productVariants.productId, productId));

    return {
      question: created!,
      slugsToInvalidate: [prod.slug, ...varSlugs.map((v) => v.slug)],
    };
  },

  async answerQuestion(questionId: string, answeredByName: string, answerText: string) {
    const [updated] = await db
      .update(productQuestions)
      .set({
        answer: answerText,
        answeredByName,
        answeredAt: new Date(),
      })
      .where(eq(productQuestions.id, questionId))
      .returning();
    if (!updated) return null;

    const prod = await db.query.products.findFirst({ where: eq(products.id, updated.productId) });
    const varSlugs = await db
      .select({ slug: productVariants.slug })
      .from(productVariants)
      .where(eq(productVariants.productId, updated.productId));

    return {
      question: updated,
      slugsToInvalidate: [prod?.slug ?? "", ...varSlugs.map((v) => v.slug)].filter(Boolean),
    };
  },

  async findVariantsForCompare(variantIds: string[]) {
    if (variantIds.length === 0) return [];
    return db
      .select({
        variantId: productVariants.id,
        productId: products.id,
        sku: productVariants.sku,
        title: productVariants.title,
        slug: productVariants.slug,
        brand: products.brand,
        categoryName: categories.name,
        categorySlug: categories.slug,
        specs: products.specs,
        highlights: products.highlights,
        attributes: productVariants.attributes,
        mrpPaise: productVariants.mrpPaise,
        sellingPricePaise: productVariants.sellingPricePaise,
        images: productVariants.images,
        ratingAvg: products.ratingAvg,
        ratingCount: products.ratingCount,
        isAssured: products.isAssured,
        availableQty: inventory.availableQty,
        sellerStoreName: sellers.storeName,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .innerJoin(sellers, eq(productVariants.sellerId, sellers.id))
      .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
      .where(and(inArray(productVariants.id, variantIds), eq(productVariants.isActive, true)));
  },
};
