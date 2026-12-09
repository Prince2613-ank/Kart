import crypto from "node:crypto";
import { inArray } from "drizzle-orm";
import { identityDb, inventoryDb } from "../../db/client.js";
import { getMongoCollections } from "../../db/mongo.js";
import { sellers } from "../../db/schema/identity.js";
import { inventory } from "../../db/schema/inventory.js";
import { valkey } from "../../lib/clients.js";

const CART_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

export interface ValkeyCartItem {
  id: string;
  variantId: string;
  quantity: number;
  savedForLater: boolean;
  createdAt: string;
}

function cartKey(userId: string): string {
  return `kart:cart:${userId}`;
}

async function readHashItems(userId: string): Promise<ValkeyCartItem[]> {
  if (valkey.status === "wait") await valkey.connect();
  const raw = await valkey.hgetall(cartKey(userId));
  const items = Object.values(raw).map((v) => JSON.parse(v) as ValkeyCartItem);
  items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return items;
}

export const cartRepository = {
  async getOrCreateCartId(userId: string): Promise<string> {
    return userId;
  },

  async findCartItemsWithDetails(userId: string) {
    const rawItems = await readHashItems(userId);
    if (rawItems.length === 0) return [];

    const variantIds = rawItems.map((i) => i.variantId);
    const enriched = await this.findVariantsByIds(variantIds);
    const varMap = new Map(enriched.map((v) => [v.variantId, v]));

    const result = [];
    for (const item of rawItems) {
      const v = varMap.get(item.variantId);
      if (!v) continue;
      result.push({
        id: item.id,
        variantId: v.variantId,
        productId: v.productId,
        title: v.title,
        slug: v.slug,
        brand: v.brand,
        sku: v.sku,
        attributes: v.attributes,
        images: v.images,
        mrpPaise: v.mrpPaise,
        sellingPricePaise: v.sellingPricePaise,
        quantity: item.quantity,
        availableQty: v.availableQty,
        isActive: v.isActive,
        savedForLater: item.savedForLater,
        sellerName: v.sellerName,
        sellerId: v.sellerId,
      });
    }
    return result;
  },

  async findVariantsByIds(variantIds: string[]) {
    if (variantIds.length === 0) return [];
    const { products, productVariants } = await getMongoCollections();
    const variants = await productVariants.find({ _id: { $in: variantIds } }).toArray();
    if (variants.length === 0) return [];

    const prodIds = Array.from(new Set(variants.map((v) => v.productId)));
    const sellerIds = Array.from(new Set(variants.map((v) => v.sellerId)));

    const [prodDocs, sellerRows, invRows] = await Promise.all([
      products.find({ _id: { $in: prodIds } }).toArray(),
      identityDb.select().from(sellers).where(inArray(sellers.id, sellerIds)),
      inventoryDb.select().from(inventory).where(inArray(inventory.variantId, variantIds)),
    ]);

    const prodMap = new Map(prodDocs.map((p) => [p._id, p]));
    const sellerMap = new Map(sellerRows.map((s) => [s.id, s]));
    const invMap = new Map(invRows.map((i) => [i.variantId, i.availableQty]));

    return variants.map((v) => {
      const p = prodMap.get(v.productId);
      const s = sellerMap.get(v.sellerId);
      return {
        variantId: v._id,
        productId: v.productId,
        sellerId: v.sellerId,
        title: v.title,
        slug: v.slug,
        brand: p?.brand ?? "Kart",
        sku: v.sku,
        attributes: v.attributes,
        images: v.images,
        mrpPaise: v.mrpPaise,
        sellingPricePaise: v.sellingPricePaise,
        availableQty: invMap.get(v._id) ?? 0,
        isActive: v.isActive,
        sellerName: s?.storeName ?? "Kart Retail",
      };
    });
  },

  async findVariantStock(variantId: string) {
    const { productVariants } = await getMongoCollections();
    const variant = await productVariants.findOne({ _id: variantId });
    if (!variant) return null;

    const invRows = await inventoryDb
      .select({ availableQty: inventory.availableQty })
      .from(inventory)
      .where(inArray(inventory.variantId, [variantId]));

    return {
      variantId: variant._id,
      isActive: variant.isActive,
      availableQty: invRows[0]?.availableQty ?? 0,
    };
  },

  async findCartItemByVariant(userId: string, variantId: string) {
    if (valkey.status === "wait") await valkey.connect();
    const raw = await valkey.hget(cartKey(userId), variantId);
    return raw ? (JSON.parse(raw) as ValkeyCartItem) : null;
  },

  async findCartItemById(userId: string, itemId: string) {
    const items = await readHashItems(userId);
    return items.find((i) => i.id === itemId) ?? null;
  },

  async insertCartItem(userId: string, variantId: string, quantity: number) {
    if (valkey.status === "wait") await valkey.connect();
    const item: ValkeyCartItem = {
      id: crypto.randomUUID(),
      variantId,
      quantity,
      savedForLater: false,
      createdAt: new Date().toISOString(),
    };
    await valkey.hset(cartKey(userId), variantId, JSON.stringify(item));
    await valkey.expire(cartKey(userId), CART_TTL_SECONDS);
    return item;
  },

  async updateCartItem(
    userId: string,
    itemId: string,
    patch: { quantity?: number; savedForLater?: boolean }
  ) {
    const existing = await this.findCartItemById(userId, itemId);
    if (!existing) return null;
    const updated: ValkeyCartItem = {
      ...existing,
      ...(patch.quantity !== undefined ? { quantity: patch.quantity } : {}),
      ...(patch.savedForLater !== undefined ? { savedForLater: patch.savedForLater } : {}),
    };
    await valkey.hset(cartKey(userId), existing.variantId, JSON.stringify(updated));
    await valkey.expire(cartKey(userId), CART_TTL_SECONDS);
    return updated;
  },

  async deleteCartItem(userId: string, itemId: string) {
    const existing = await this.findCartItemById(userId, itemId);
    if (!existing) return null;
    await valkey.hdel(cartKey(userId), existing.variantId);
    return existing;
  },

  async clearActiveItems(userId: string) {
    const items = await readHashItems(userId);
    const toRemove = items.filter((i) => !i.savedForLater).map((i) => i.variantId);
    if (toRemove.length > 0) {
      await valkey.hdel(cartKey(userId), ...toRemove);
    }
  },
};
