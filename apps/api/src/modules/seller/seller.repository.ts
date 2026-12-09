import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import {
  categories,
  inventory,
  orderItems,
  orders,
  payments,
  products,
  productVariants,
  sellers,
} from "../../db/schema/index.js";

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
    return db.query.sellers.findFirst({
      where: eq(sellers.userId, userId),
    });
  },

  async findFirstSeller() {
    return db.query.sellers.findFirst();
  },

  async listCategories() {
    return db
      .select({
        id: categories.id,
        name: categories.name,
        slug: categories.slug,
      })
      .from(categories)
      .orderBy(categories.displayOrder, categories.name);
  },

  async findCategoryById(categoryId: string) {
    return db.query.categories.findFirst({
      where: eq(categories.id, categoryId),
    });
  },

  async listVariantsBySeller(sellerId: string) {
    const rows = await db
      .select({
        variantId: productVariants.id,
        productId: products.id,
        productTitle: products.title,
        productSlug: products.slug,
        categoryName: categories.name,
        brand: products.brand,
        sku: productVariants.sku,
        title: productVariants.title,
        slug: productVariants.slug,
        attributes: productVariants.attributes,
        mrpPaise: productVariants.mrpPaise,
        sellingPricePaise: productVariants.sellingPricePaise,
        availableQty: sql<number>`COALESCE(${inventory.availableQty}, 0)`,
        reservedQty: sql<number>`COALESCE(${inventory.reservedQty}, 0)`,
        isActive: productVariants.isActive,
        images: productVariants.images,
        createdAt: productVariants.createdAt,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
      .where(eq(productVariants.sellerId, sellerId))
      .orderBy(desc(productVariants.createdAt));

    return rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
    }));
  },

  async findVariantOwnershipAndSlugs(variantId: string) {
    const rows = await db
      .select({
        id: productVariants.id,
        productId: productVariants.productId,
        sellerId: productVariants.sellerId,
        sku: productVariants.sku,
        slug: productVariants.slug,
        mrpPaise: productVariants.mrpPaise,
        sellingPricePaise: productVariants.sellingPricePaise,
        productSlug: products.slug,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .where(eq(productVariants.id, variantId));

    return rows[0] ?? null;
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
    return db.transaction(async (tx) => {
      const [createdProduct] = await tx
        .insert(products)
        .values({
          categoryId: input.categoryId,
          brand: input.brand,
          title: input.title,
          slug: input.productSlug,
          description: input.description,
          highlights: input.highlights,
          specs: input.specs,
          isAssured: input.isAssured,
        })
        .returning();

      const [createdVariant] = await tx
        .insert(productVariants)
        .values({
          productId: createdProduct!.id,
          sellerId: input.sellerId,
          sku: input.sku,
          title: input.variantTitle,
          slug: input.variantSlug,
          attributes: input.attributes,
          mrpPaise: input.mrpPaise,
          sellingPricePaise: input.sellingPricePaise,
          images: input.images,
          isActive: true,
        })
        .returning();

      await tx.insert(inventory).values({
        variantId: createdVariant!.id,
        availableQty: input.availableQty,
        reservedQty: 0,
        warehousePincode: input.warehousePincode,
      });

      return {
        product: createdProduct!,
        variant: createdVariant!,
      };
    });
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
    return db.transaction(async (tx) => {
      const variantUpdates: Partial<typeof productVariants.$inferInsert> = {};
      if (patch.title !== undefined) variantUpdates.title = patch.title;
      if (patch.mrpPaise !== undefined) variantUpdates.mrpPaise = patch.mrpPaise;
      if (patch.sellingPricePaise !== undefined) {
        variantUpdates.sellingPricePaise = patch.sellingPricePaise;
      }
      if (patch.isActive !== undefined) variantUpdates.isActive = patch.isActive;
      if (patch.images !== undefined) variantUpdates.images = patch.images;
      if (patch.attributes !== undefined) variantUpdates.attributes = patch.attributes;

      if (Object.keys(variantUpdates).length > 0) {
        await tx
          .update(productVariants)
          .set(variantUpdates)
          .where(and(eq(productVariants.id, variantId), eq(productVariants.sellerId, sellerId)));
      }

      if (patch.availableQty !== undefined) {
        await tx
          .update(inventory)
          .set({
            availableQty: patch.availableQty,
            version: sql`${inventory.version} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(inventory.variantId, variantId));
      }

      const [updated] = await tx
        .select({
          variantId: productVariants.id,
          productId: products.id,
          productTitle: products.title,
          productSlug: products.slug,
          categoryName: categories.name,
          brand: products.brand,
          sku: productVariants.sku,
          title: productVariants.title,
          slug: productVariants.slug,
          attributes: productVariants.attributes,
          mrpPaise: productVariants.mrpPaise,
          sellingPricePaise: productVariants.sellingPricePaise,
          availableQty: sql<number>`COALESCE(${inventory.availableQty}, 0)`,
          reservedQty: sql<number>`COALESCE(${inventory.reservedQty}, 0)`,
          isActive: productVariants.isActive,
          images: productVariants.images,
          createdAt: productVariants.createdAt,
        })
        .from(productVariants)
        .innerJoin(products, eq(productVariants.productId, products.id))
        .innerJoin(categories, eq(products.categoryId, categories.id))
        .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
        .where(and(eq(productVariants.id, variantId), eq(productVariants.sellerId, sellerId)));

      const siblingSlugs = await tx
        .select({ slug: productVariants.slug })
        .from(productVariants)
        .where(eq(productVariants.productId, updated!.productId));

      return {
        variant: {
          ...updated!,
          createdAt: updated!.createdAt.toISOString(),
        },
        slugsToInvalidate: [updated!.productSlug, ...siblingSlugs.map((s) => s.slug)],
      };
    });
  },

  async listOrdersForSeller(sellerId: string) {
    const rows = await db
      .select({
        orderItemId: orderItems.id,
        orderId: orders.id,
        orderNumber: orders.orderNumber,
        orderStatus: orders.status,
        itemStatus: orderItems.status,
        variantId: orderItems.variantId,
        sku: productVariants.sku,
        titleSnapshot: orderItems.titleSnapshot,
        attributesSnapshot: orderItems.attributesSnapshot,
        unitPricePaise: orderItems.unitPricePaise,
        quantity: orderItems.quantity,
        addressSnapshot: orders.addressSnapshot,
        createdAt: orders.createdAt,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .innerJoin(productVariants, eq(orderItems.variantId, productVariants.id))
      .where(eq(orderItems.sellerId, sellerId))
      .orderBy(desc(orders.createdAt));

    return rows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async findOrderItemById(orderItemId: string) {
    return db.query.orderItems.findFirst({
      where: eq(orderItems.id, orderItemId),
    });
  },

  async advanceOrderItemStatusForSeller(
    sellerId: string,
    orderItemId: string,
    nextStatus: SellerOrderItemStatus
  ) {
    return db.transaction(async (tx) => {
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
    return db.transaction(async (tx) => {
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
          .update(inventory)
          .set({
            availableQty: sql`${inventory.availableQty} + ${targetItem.quantity}`,
            version: sql`${inventory.version} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(inventory.variantId, targetItem.variantId));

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
        itemStatus: nextStatus,
        orderStatus: nextStatus,
      };
    });
  },
};
