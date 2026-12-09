import crypto from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { identityDb, inventoryDb, ordersDb } from "../../db/client.js";
import { getMongoCollections } from "../../db/mongo.js";
import { sellers } from "../../db/schema/identity.js";
import { inventory } from "../../db/schema/inventory.js";
import { orderItems, orders, payments } from "../../db/schema/orders.js";

export type SellerOrderItemStatus = "PACKED" | "SHIPPED" | "OUT_FOR_DELIVERY" | "DELIVERED";

const STATUS_PROGRESSION = [
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export const sellerRepository = {
  async findSellerByUserId(userId: string) {
    return identityDb.query.sellers.findFirst({
      where: eq(sellers.userId, userId),
    });
  },

  async findFirstSeller() {
    return identityDb.query.sellers.findFirst();
  },

  async listCategories() {
    const { categories } = await getMongoCollections();
    const docs = await categories.find({}).sort({ displayOrder: 1, name: 1 }).toArray();
    return docs.map((c) => ({
      id: c._id,
      name: c.name,
      slug: c.slug,
    }));
  },

  async findCategoryById(categoryId: string) {
    const { categories } = await getMongoCollections();
    const doc = await categories.findOne({ _id: categoryId });
    return doc ? { ...doc, id: doc._id } : null;
  },

  async listVariantsBySeller(sellerId: string) {
    const { categories, products, productVariants } = await getMongoCollections();
    const variantDocs = await productVariants.find({ sellerId }).sort({ createdAt: -1 }).toArray();
    if (variantDocs.length === 0) return [];

    const prodIds = Array.from(new Set(variantDocs.map((v) => v.productId)));
    const varIds = variantDocs.map((v) => v._id);

    const [prodDocs, catDocs, invRows] = await Promise.all([
      products.find({ _id: { $in: prodIds } }).toArray(),
      categories.find({}).toArray(),
      inventoryDb.select().from(inventory).where(inArray(inventory.variantId, varIds)),
    ]);

    const prodMap = new Map(prodDocs.map((p) => [p._id, p]));
    const catMap = new Map(catDocs.map((c) => [c._id, c]));
    const invMap = new Map(invRows.map((i) => [i.variantId, i]));

    return variantDocs.map((v) => {
      const p = prodMap.get(v.productId);
      const c = p ? catMap.get(p.categoryId) : undefined;
      const inv = invMap.get(v._id);
      return {
        variantId: v._id,
        productId: v.productId,
        productTitle: p?.title ?? v.title,
        productSlug: p?.slug ?? v.slug,
        categoryName: c?.name ?? "Electronics",
        brand: p?.brand ?? "Kart",
        sku: v.sku,
        title: v.title,
        slug: v.slug,
        attributes: v.attributes,
        mrpPaise: v.mrpPaise,
        sellingPricePaise: v.sellingPricePaise,
        availableQty: inv?.availableQty ?? 0,
        reservedQty: inv?.reservedQty ?? 0,
        isActive: v.isActive,
        images: v.images,
        createdAt: v.createdAt.toISOString(),
      };
    });
  },

  async findVariantOwnershipAndSlugs(variantId: string) {
    const { products, productVariants } = await getMongoCollections();
    const v = await productVariants.findOne({ _id: variantId });
    if (!v) return null;
    const p = await products.findOne({ _id: v.productId });
    if (!p) return null;

    return {
      id: v._id,
      productId: v.productId,
      sellerId: v.sellerId,
      sku: v.sku,
      slug: v.slug,
      mrpPaise: v.mrpPaise,
      sellingPricePaise: v.sellingPricePaise,
      productSlug: p.slug,
    };
  },

  async createProductAndVariant(input: {
    sellerId: string;
    categoryId: string;
    brand: string;
    title: string;
    productSlug: string;
    description: string;
    highlights: string[];
    specs: Record<string, Record<string, string>>;
    isAssured: boolean;
    sku: string;
    variantTitle: string;
    variantSlug: string;
    attributes: Record<string, string>;
    mrpPaise: number;
    sellingPricePaise: number;
    availableQty: number;
    warehousePincode: string;
    images: string[];
  }) {
    const { products, productVariants } = await getMongoCollections();
    const now = new Date();
    const productId = crypto.randomUUID();
    const variantId = crypto.randomUUID();

    const productDoc = {
      _id: productId,
      categoryId: input.categoryId,
      brand: input.brand,
      title: input.title,
      slug: input.productSlug,
      description: input.description,
      highlights: input.highlights,
      specs: input.specs,
      ratingAvg: "0.00",
      ratingCount: 0,
      isAssured: input.isAssured,
      createdAt: now,
      updatedAt: now,
    };
    const variantDoc = {
      _id: variantId,
      productId,
      sellerId: input.sellerId,
      sku: input.sku,
      title: input.variantTitle,
      slug: input.variantSlug,
      attributes: input.attributes,
      mrpPaise: input.mrpPaise,
      sellingPricePaise: input.sellingPricePaise,
      images: input.images,
      isActive: true,
      createdAt: now,
    };

    try {
      await products.insertOne(productDoc);
      await productVariants.insertOne(variantDoc);
      await inventoryDb.insert(inventory).values({
        variantId,
        availableQty: input.availableQty,
        reservedQty: 0,
        warehousePincode: input.warehousePincode,
      });
    } catch (err) {
      // Best-effort compensating rollback in MongoDB if Inventory insert fails
      await Promise.allSettled([
        productVariants.deleteOne({ _id: variantId }),
        products.deleteOne({ _id: productId }),
      ]);
      throw err;
    }

    return {
      product: { ...productDoc, id: productId },
      variant: { ...variantDoc, id: variantId },
    };
  },

  async updateVariantForSeller(
    sellerId: string,
    variantId: string,
    patch: {
      title?: string;
      mrpPaise?: number;
      sellingPricePaise?: number;
      availableQty?: number;
      isActive?: boolean;
      images?: string[];
      attributes?: Record<string, string>;
    }
  ) {
    const { categories, products, productVariants } = await getMongoCollections();
    const variantUpdates: Partial<Record<string, unknown>> = {};
    if (patch.title !== undefined) variantUpdates.title = patch.title;
    if (patch.mrpPaise !== undefined) variantUpdates.mrpPaise = patch.mrpPaise;
    if (patch.sellingPricePaise !== undefined) {
      variantUpdates.sellingPricePaise = patch.sellingPricePaise;
    }
    if (patch.isActive !== undefined) variantUpdates.isActive = patch.isActive;
    if (patch.images !== undefined) variantUpdates.images = patch.images;
    if (patch.attributes !== undefined) variantUpdates.attributes = patch.attributes;

    if (Object.keys(variantUpdates).length > 0) {
      await productVariants.updateOne({ _id: variantId, sellerId }, { $set: variantUpdates });
    }

    if (patch.availableQty !== undefined) {
      await inventoryDb
        .update(inventory)
        .set({
          availableQty: patch.availableQty,
          version: sql`${inventory.version} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(inventory.variantId, variantId));
    }

    const updated = await productVariants.findOne({ _id: variantId, sellerId });
    const prod = await products.findOne({ _id: updated!.productId });
    const [cat, invRows, siblingDocs] = await Promise.all([
      prod ? categories.findOne({ _id: prod.categoryId }) : null,
      inventoryDb.select().from(inventory).where(eq(inventory.variantId, variantId)),
      productVariants.find({ productId: updated!.productId }).project({ slug: 1 }).toArray(),
    ]);

    const inv = invRows[0];
    return {
      variant: {
        variantId: updated!._id,
        productId: updated!.productId,
        productTitle: prod?.title ?? updated!.title,
        productSlug: prod?.slug ?? updated!.slug,
        categoryName: cat?.name ?? "Electronics",
        brand: prod?.brand ?? "Kart",
        sku: updated!.sku,
        title: updated!.title,
        slug: updated!.slug,
        attributes: updated!.attributes,
        mrpPaise: updated!.mrpPaise,
        sellingPricePaise: updated!.sellingPricePaise,
        availableQty: inv?.availableQty ?? 0,
        reservedQty: inv?.reservedQty ?? 0,
        isActive: updated!.isActive,
        images: updated!.images,
        createdAt: updated!.createdAt.toISOString(),
      },
      slugsToInvalidate: [prod?.slug ?? "", ...siblingDocs.map((s) => String(s.slug))].filter(
        Boolean
      ),
    };
  },

  async listOrdersForSeller(sellerId: string) {
    const rows = await ordersDb
      .select({
        orderItemId: orderItems.id,
        orderId: orders.id,
        orderNumber: orders.orderNumber,
        orderStatus: orders.status,
        itemStatus: orderItems.status,
        variantId: orderItems.variantId,
        titleSnapshot: orderItems.titleSnapshot,
        attributesSnapshot: orderItems.attributesSnapshot,
        unitPricePaise: orderItems.unitPricePaise,
        quantity: orderItems.quantity,
        addressSnapshot: orders.addressSnapshot,
        createdAt: orders.createdAt,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .where(eq(orderItems.sellerId, sellerId))
      .orderBy(desc(orders.createdAt));

    if (rows.length === 0) return [];

    const { productVariants } = await getMongoCollections();
    const variantIds = Array.from(new Set(rows.map((r) => r.variantId)));
    const variants = await productVariants
      .find({ _id: { $in: variantIds } })
      .project({ _id: 1, sku: 1 })
      .toArray();
    const skuMap = new Map(variants.map((v) => [String(v._id), String(v.sku)]));

    return rows.map((r) => ({
      ...r,
      sku: skuMap.get(r.variantId) ?? "SKU",
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async findOrderItemById(orderItemId: string) {
    return ordersDb.query.orderItems.findFirst({
      where: eq(orderItems.id, orderItemId),
    });
  },

  async advanceOrderItemStatusForSeller(
    sellerId: string,
    orderItemId: string,
    nextStatus: SellerOrderItemStatus
  ) {
    return ordersDb.transaction(async (tx) => {
      await tx
        .update(orderItems)
        .set({ status: nextStatus })
        .where(and(eq(orderItems.id, orderItemId), eq(orderItems.sellerId, sellerId)));

      const targetItem = await tx.query.orderItems.findFirst({
        where: and(eq(orderItems.id, orderItemId), eq(orderItems.sellerId, sellerId)),
      });

      const siblingItems = await tx
        .select({ status: orderItems.status })
        .from(orderItems)
        .where(eq(orderItems.orderId, targetItem!.orderId));

      const activeStatuses = siblingItems
        .map((i) => i.status)
        .filter((s) => s !== "CANCELLED" && s !== "REFUNDED");

      let syncedOrderStatus: (typeof STATUS_PROGRESSION)[number] | null = null;
      if (activeStatuses.length > 0) {
        const minRank = Math.min(
          ...activeStatuses.map((s) => {
            const idx = STATUS_PROGRESSION.indexOf(s as (typeof STATUS_PROGRESSION)[number]);
            return idx === -1 ? 0 : idx;
          })
        );
        syncedOrderStatus = STATUS_PROGRESSION[minRank] ?? "CONFIRMED";
        await tx
          .update(orders)
          .set({ status: syncedOrderStatus, updatedAt: new Date() })
          .where(
            and(
              eq(orders.id, targetItem!.orderId),
              inArray(orders.status, ["CONFIRMED", "PACKED", "SHIPPED", "OUT_FOR_DELIVERY"])
            )
          );
      }

      return {
        orderId: targetItem!.orderId,
        orderItemId: targetItem!.id,
        itemStatus: targetItem!.status,
        orderStatus: syncedOrderStatus ?? nextStatus,
      };
    });
  },

  async processReturnForSeller(sellerId: string, orderItemId: string, approve: boolean) {
    const orderResult = await ordersDb.transaction(async (tx) => {
      const targetItem = await tx.query.orderItems.findFirst({
        where: and(eq(orderItems.id, orderItemId), eq(orderItems.sellerId, sellerId)),
      });
      if (!targetItem) return null;

      const nextStatus = approve ? ("REFUNDED" as const) : ("DELIVERED" as const);
      await tx
        .update(orderItems)
        .set({ status: nextStatus })
        .where(and(eq(orderItems.id, orderItemId), eq(orderItems.sellerId, sellerId)));

      if (approve) {
        await tx
          .update(payments)
          .set({ status: "REFUNDED", updatedAt: new Date() })
          .where(eq(payments.orderId, targetItem.orderId));
      }

      await tx
        .update(orders)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(orders.id, targetItem.orderId));

      return {
        orderId: targetItem.orderId,
        orderItemId: targetItem.id,
        variantId: targetItem.variantId,
        quantity: targetItem.quantity,
        itemStatus: nextStatus,
        orderStatus: nextStatus,
      };
    });

    if (orderResult && approve) {
      await inventoryDb
        .update(inventory)
        .set({
          availableQty: sql`${inventory.availableQty} + ${orderResult.quantity}`,
          version: sql`${inventory.version} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(inventory.variantId, orderResult.variantId));
    }

    return orderResult;
  },
};
