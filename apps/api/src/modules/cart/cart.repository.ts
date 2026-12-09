import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "../../db/client.js";
import {
  cartItems,
  carts,
  inventory,
  products,
  productVariants,
  sellers,
} from "../../db/schema/index.js";

export const cartRepository = {
  async getOrCreateCartId(userId: string): Promise<string> {
    const existing = await db.query.carts.findFirst({
      where: eq(carts.userId, userId),
    });
    if (existing) return existing.id;

    const [created] = await db
      .insert(carts)
      .values({ userId })
      .onConflictDoNothing({ target: carts.userId })
      .returning();

    if (created) return created.id;

    const refetched = await db.query.carts.findFirst({
      where: eq(carts.userId, userId),
    });
    return refetched!.id;
  },

  async findCartItemsWithDetails(cartId: string) {
    return db
      .select({
        id: cartItems.id,
        variantId: productVariants.id,
        productId: products.id,
        title: productVariants.title,
        slug: productVariants.slug,
        brand: products.brand,
        sku: productVariants.sku,
        attributes: productVariants.attributes,
        images: productVariants.images,
        mrpPaise: productVariants.mrpPaise,
        sellingPricePaise: productVariants.sellingPricePaise,
        quantity: cartItems.quantity,
        availableQty: inventory.availableQty,
        isActive: productVariants.isActive,
        savedForLater: cartItems.savedForLater,
        sellerName: sellers.storeName,
      })
      .from(cartItems)
      .innerJoin(productVariants, eq(cartItems.variantId, productVariants.id))
      .innerJoin(products, eq(productVariants.productId, products.id))
      .innerJoin(sellers, eq(productVariants.sellerId, sellers.id))
      .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
      .where(eq(cartItems.cartId, cartId))
      .orderBy(asc(cartItems.createdAt));
  },

  async findVariantsByIds(variantIds: string[]) {
    if (variantIds.length === 0) return [];
    return db
      .select({
        variantId: productVariants.id,
        productId: products.id,
        title: productVariants.title,
        slug: productVariants.slug,
        brand: products.brand,
        sku: productVariants.sku,
        attributes: productVariants.attributes,
        images: productVariants.images,
        mrpPaise: productVariants.mrpPaise,
        sellingPricePaise: productVariants.sellingPricePaise,
        availableQty: inventory.availableQty,
        isActive: productVariants.isActive,
        sellerName: sellers.storeName,
      })
      .from(productVariants)
      .innerJoin(products, eq(productVariants.productId, products.id))
      .innerJoin(sellers, eq(productVariants.sellerId, sellers.id))
      .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
      .where(inArray(productVariants.id, variantIds));
  },

  async findVariantStock(variantId: string) {
    const rows = await db
      .select({
        variantId: productVariants.id,
        isActive: productVariants.isActive,
        availableQty: inventory.availableQty,
      })
      .from(productVariants)
      .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
      .where(eq(productVariants.id, variantId))
      .limit(1);
    return rows[0] ?? null;
  },

  async findCartItemByVariant(cartId: string, variantId: string) {
    return db.query.cartItems.findFirst({
      where: and(eq(cartItems.cartId, cartId), eq(cartItems.variantId, variantId)),
    });
  },

  async findCartItemById(cartId: string, itemId: string) {
    return db.query.cartItems.findFirst({
      where: and(eq(cartItems.id, itemId), eq(cartItems.cartId, cartId)),
    });
  },

  async insertCartItem(cartId: string, variantId: string, quantity: number) {
    const [inserted] = await db
      .insert(cartItems)
      .values({ cartId, variantId, quantity, savedForLater: false })
      .returning();
    await db.update(carts).set({ updatedAt: new Date() }).where(eq(carts.id, cartId));
    return inserted!;
  },

  async updateCartItem(
    cartId: string,
    itemId: string,
    patch: { quantity?: number; savedForLater?: boolean }
  ) {
    const [updated] = await db
      .update(cartItems)
      .set(patch)
      .where(and(eq(cartItems.id, itemId), eq(cartItems.cartId, cartId)))
      .returning();
    await db.update(carts).set({ updatedAt: new Date() }).where(eq(carts.id, cartId));
    return updated ?? null;
  },

  async deleteCartItem(cartId: string, itemId: string) {
    const [deleted] = await db
      .delete(cartItems)
      .where(and(eq(cartItems.id, itemId), eq(cartItems.cartId, cartId)))
      .returning();
    await db.update(carts).set({ updatedAt: new Date() }).where(eq(carts.id, cartId));
    return deleted ?? null;
  },
};
