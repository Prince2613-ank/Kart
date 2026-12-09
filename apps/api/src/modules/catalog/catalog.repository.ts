import crypto from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { identityDb, inventoryDb } from "../../db/client.js";
import { getMongoCollections } from "../../db/mongo.js";
import { getGraphRecommendedProductIds } from "../../db/neo4j.js";
import { sellers, users } from "../../db/schema/identity.js";
import { inventory, pincodeServiceability } from "../../db/schema/inventory.js";

export const catalogRepository = {
  async findProductDetailBySlug(slug: string) {
    const { categories, products, productVariants, reviews, productQuestions } =
      await getMongoCollections();

    const matchedVariant = await productVariants.findOne({ slug });
    let productId = matchedVariant?.productId;
    const activeVariantId = matchedVariant?._id;

    if (!productId) {
      const matchedProduct = await products.findOne({ slug });
      productId = matchedProduct?._id;
    }
    if (!productId) return null;

    const prodDoc = await products.findOne({ _id: productId });
    if (!prodDoc) return null;

    const categoryDoc = await categories.findOne({ _id: prodDoc.categoryId });
    const product = {
      id: prodDoc._id,
      brand: prodDoc.brand,
      title: prodDoc.title,
      slug: prodDoc.slug,
      description: prodDoc.description,
      highlights: prodDoc.highlights,
      specs: prodDoc.specs,
      ratingAvg: prodDoc.ratingAvg,
      ratingCount: prodDoc.ratingCount,
      isAssured: prodDoc.isAssured,
      categoryName: categoryDoc?.name ?? "Electronics",
      categorySlug: categoryDoc?.slug ?? "electronics",
    };

    const variantDocs = await productVariants.find({ productId, isActive: true }).toArray();
    if (variantDocs.length === 0) return null;

    const variantIds = variantDocs.map((v) => v._id);
    const sellerIds = Array.from(new Set(variantDocs.map((v) => v.sellerId)));

    const [invRows, sellerRows, reviewDocs, questionDocs, graphRecIds] = await Promise.all([
      inventoryDb.select().from(inventory).where(inArray(inventory.variantId, variantIds)),
      identityDb.select().from(sellers).where(inArray(sellers.id, sellerIds)),
      reviews.find({ productId }).sort({ createdAt: -1 }).limit(20).toArray(),
      productQuestions
        .find({ productId })
        .sort({ helpfulCount: -1, createdAt: -1 })
        .limit(15)
        .toArray(),
      getGraphRecommendedProductIds(productId, 4),
    ]);

    const invMap = new Map(invRows.map((i) => [i.variantId, i.availableQty]));
    const sellerMap = new Map(sellerRows.map((s) => [s.id, s]));

    const authorIds = Array.from(
      new Set([...reviewDocs.map((r) => r.userId), ...questionDocs.map((q) => q.userId)])
    );
    const authorRows =
      authorIds.length > 0
        ? await identityDb
            .select({ id: users.id, name: users.name, email: users.email })
            .from(users)
            .where(inArray(users.id, authorIds))
        : [];
    const authorMap = new Map(authorRows.map((u) => [u.id, u]));

    const activeVariants = variantDocs.map((v) => {
      const s = sellerMap.get(v.sellerId);
      return {
        variantId: v._id,
        sku: v.sku,
        title: v.title,
        slug: v.slug,
        attributes: v.attributes,
        mrpPaise: v.mrpPaise,
        sellingPricePaise: v.sellingPricePaise,
        images: v.images,
        isActive: v.isActive,
        availableQty: invMap.get(v._id) ?? 0,
        sellerId: v.sellerId,
        sellerStoreName: s?.storeName ?? "Kart Retail",
        sellerRatingAvg: s?.ratingAvg ?? "4.50",
        sellerIsVerified: s?.isVerified ?? true,
      };
    });

    const reviewRows = reviewDocs.map((r) => {
      const author = authorMap.get(r.userId);
      return {
        id: r._id,
        rating: r.rating,
        title: r.title,
        comment: r.comment,
        isVerifiedPurchase: r.isVerifiedPurchase,
        helpfulCount: r.helpfulCount,
        createdAt: r.createdAt,
        authorName: author?.name ?? null,
        authorEmail: author?.email ?? "customer@kart.local",
      };
    });

    const questionRows = questionDocs.map((q) => {
      const author = authorMap.get(q.userId);
      return {
        id: q._id,
        question: q.question,
        answer: q.answer,
        answeredByName: q.answeredByName,
        helpfulCount: q.helpfulCount,
        createdAt: q.createdAt,
        answeredAt: q.answeredAt,
        authorName: author?.name ?? null,
        authorEmail: author?.email ?? "customer@kart.local",
      };
    });

    // Graph-first similar products (Neo4j), topped up with MongoDB same-category products
    const candidateProds = await products
      .find({ _id: { $ne: productId } })
      .sort({ ratingCount: -1 })
      .limit(12)
      .toArray();

    candidateProds.sort((a, b) => {
      const aGraph = graphRecIds.indexOf(a._id);
      const bGraph = graphRecIds.indexOf(b._id);
      if (aGraph !== -1 || bGraph !== -1) {
        if (aGraph === -1) return 1;
        if (bGraph === -1) return -1;
        return aGraph - bGraph;
      }
      const aSameCat = a.categoryId === prodDoc.categoryId ? 0 : 1;
      const bSameCat = b.categoryId === prodDoc.categoryId ? 0 : 1;
      return aSameCat - bSameCat || b.ratingCount - a.ratingCount;
    });

    const topSimilarProds = candidateProds.slice(0, 4);
    const similarVars =
      topSimilarProds.length > 0
        ? await productVariants
            .find({ isActive: true, productId: { $in: topSimilarProds.map((p) => p._id) } })
            .toArray()
        : [];
    const simCatDocs = await categories.find({}).toArray();
    const simCatMap = new Map(simCatDocs.map((c) => [c._id, c]));
    const simInvRows =
      similarVars.length > 0
        ? await inventoryDb
            .select()
            .from(inventory)
            .where(
              inArray(
                inventory.variantId,
                similarVars.map((v) => v._id)
              )
            )
        : [];
    const simInvMap = new Map(simInvRows.map((i) => [i.variantId, i.availableQty]));

    const simProdMap = new Map(topSimilarProds.map((p) => [p._id, p]));
    const seenSimProds = new Set<string>();
    const similarRows = [];
    for (const v of similarVars) {
      if (seenSimProds.has(v.productId)) continue;
      seenSimProds.add(v.productId);
      const p = simProdMap.get(v.productId);
      if (!p) continue;
      similarRows.push({
        variantId: v._id,
        productId: p._id,
        title: v.title,
        slug: v.slug,
        brand: p.brand,
        categorySlug: simCatMap.get(p.categoryId)?.slug ?? "electronics",
        mrpPaise: v.mrpPaise,
        sellingPricePaise: v.sellingPricePaise,
        images: v.images,
        ratingAvg: p.ratingAvg,
        ratingCount: p.ratingCount,
        isAssured: p.isAssured,
        availableQty: simInvMap.get(v._id) ?? 0,
      });
    }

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
    return inventoryDb.query.pincodeServiceability.findFirst({
      where: eq(pincodeServiceability.pincode, pincode),
    });
  },

  async createReview(
    productId: string,
    userId: string,
    input: { rating: number; title: string; comment: string }
  ) {
    const { products, productVariants, reviews } = await getMongoCollections();
    const product = await products.findOne({ _id: productId });
    if (!product) return null;

    const newReview = {
      _id: crypto.randomUUID(),
      productId,
      userId,
      rating: input.rating,
      title: input.title,
      comment: input.comment,
      isVerifiedPurchase: false,
      helpfulCount: 0,
      createdAt: new Date(),
    };
    await reviews.insertOne(newReview);

    const agg = await reviews
      .aggregate<{ avg: number; cnt: number }>([
        { $match: { productId } },
        { $group: { _id: "$productId", avg: { $avg: "$rating" }, cnt: { $sum: 1 } } },
      ])
      .toArray();
    const stats = agg[0];
    if (stats) {
      await products.updateOne(
        { _id: productId },
        {
          $set: {
            ratingAvg: stats.avg.toFixed(2),
            ratingCount: stats.cnt,
            updatedAt: new Date(),
          },
        }
      );
    }

    const variantSlugs = await productVariants.find({ productId }).project({ slug: 1 }).toArray();
    return {
      review: { ...newReview, id: newReview._id },
      slugsToInvalidate: [product.slug, ...variantSlugs.map((v) => String(v.slug))],
    };
  },

  async incrementReviewHelpful(reviewId: string) {
    const { products, productVariants, reviews } = await getMongoCollections();
    const updated = await reviews.findOneAndUpdate(
      { _id: reviewId },
      { $inc: { helpfulCount: 1 } },
      { returnDocument: "after" }
    );
    if (!updated) return null;

    const prod = await products.findOne({ _id: updated.productId });
    const varSlugs = await productVariants
      .find({ productId: updated.productId })
      .project({ slug: 1 })
      .toArray();

    return {
      reviewId: updated._id,
      helpfulCount: updated.helpfulCount,
      slugsToInvalidate: [prod?.slug ?? "", ...varSlugs.map((v) => String(v.slug))].filter(Boolean),
    };
  },

  async createQuestion(productId: string, userId: string, questionText: string) {
    const { products, productVariants, productQuestions } = await getMongoCollections();
    const prod = await products.findOne({ _id: productId });
    if (!prod) return null;

    const doc = {
      _id: crypto.randomUUID(),
      productId,
      userId,
      question: questionText,
      answer: null,
      answeredByName: null,
      helpfulCount: 0,
      createdAt: new Date(),
      answeredAt: null,
    };
    await productQuestions.insertOne(doc);

    const varSlugs = await productVariants.find({ productId }).project({ slug: 1 }).toArray();
    return {
      question: { ...doc, id: doc._id },
      slugsToInvalidate: [prod.slug, ...varSlugs.map((v) => String(v.slug))],
    };
  },

  async answerQuestion(questionId: string, answeredByName: string, answerText: string) {
    const { products, productVariants, productQuestions } = await getMongoCollections();
    const updated = await productQuestions.findOneAndUpdate(
      { _id: questionId },
      { $set: { answer: answerText, answeredByName, answeredAt: new Date() } },
      { returnDocument: "after" }
    );
    if (!updated) return null;

    const prod = await products.findOne({ _id: updated.productId });
    const varSlugs = await productVariants
      .find({ productId: updated.productId })
      .project({ slug: 1 })
      .toArray();

    return {
      question: { ...updated, id: updated._id },
      slugsToInvalidate: [prod?.slug ?? "", ...varSlugs.map((v) => String(v.slug))].filter(Boolean),
    };
  },

  async findVariantsForCompare(variantIds: string[]) {
    if (variantIds.length === 0) return [];
    const { categories, products, productVariants } = await getMongoCollections();
    const variants = await productVariants
      .find({ _id: { $in: variantIds }, isActive: true })
      .toArray();
    if (variants.length === 0) return [];

    const prodIds = Array.from(new Set(variants.map((v) => v.productId)));
    const sellerIds = Array.from(new Set(variants.map((v) => v.sellerId)));

    const [prodDocs, catDocs, sellerRows, invRows] = await Promise.all([
      products.find({ _id: { $in: prodIds } }).toArray(),
      categories.find({}).toArray(),
      identityDb.select().from(sellers).where(inArray(sellers.id, sellerIds)),
      inventoryDb.select().from(inventory).where(inArray(inventory.variantId, variantIds)),
    ]);

    const prodMap = new Map(prodDocs.map((p) => [p._id, p]));
    const catMap = new Map(catDocs.map((c) => [c._id, c]));
    const sellerMap = new Map(sellerRows.map((s) => [s.id, s]));
    const invMap = new Map(invRows.map((i) => [i.variantId, i.availableQty]));

    return variants.map((v) => {
      const p = prodMap.get(v.productId)!;
      const c = catMap.get(p.categoryId);
      const s = sellerMap.get(v.sellerId);
      return {
        variantId: v._id,
        productId: p._id,
        sku: v.sku,
        title: v.title,
        slug: v.slug,
        brand: p.brand,
        categoryName: c?.name ?? "Electronics",
        categorySlug: c?.slug ?? "electronics",
        specs: p.specs,
        highlights: p.highlights,
        attributes: v.attributes,
        mrpPaise: v.mrpPaise,
        sellingPricePaise: v.sellingPricePaise,
        images: v.images,
        ratingAvg: p.ratingAvg,
        ratingCount: p.ratingCount,
        isAssured: p.isAssured,
        availableQty: invMap.get(v._id) ?? 0,
        sellerStoreName: s?.storeName ?? "Kart Retail",
      };
    });
  },
};
