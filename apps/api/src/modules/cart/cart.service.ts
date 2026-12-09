import type {
  AddToCartRequest,
  CartItemResponse,
  CartPriceSummary,
  CartResponse,
  MergeCartRequest,
  UpdateCartItemRequest,
} from "@kart/shared";
import { AppError } from "../../common/errors/AppError.js";
import { cartRepository } from "./cart.repository.js";

const FREE_DELIVERY_THRESHOLD_PAISE = 49900; // ₹499
const DELIVERY_FEE_PAISE = 4000; // ₹40

function computeSummary(activeItems: CartItemResponse[]): CartPriceSummary {
  let itemCount = 0;
  let totalMrpPaise = 0;
  let subtotalSellingPaise = 0;

  for (const item of activeItems) {
    itemCount += item.quantity;
    totalMrpPaise += item.mrpPaise * item.quantity;
    subtotalSellingPaise += item.sellingPricePaise * item.quantity;
  }

  const totalDiscountPaise = Math.max(0, totalMrpPaise - subtotalSellingPaise);
  const deliveryFeePaise =
    subtotalSellingPaise === 0 || subtotalSellingPaise >= FREE_DELIVERY_THRESHOLD_PAISE
      ? 0
      : DELIVERY_FEE_PAISE;
  const totalPayablePaise = subtotalSellingPaise + deliveryFeePaise;
  const totalSavingsPaise = totalDiscountPaise;

  return {
    itemCount,
    totalMrpPaise,
    totalDiscountPaise,
    deliveryFeePaise,
    totalPayablePaise,
    totalSavingsPaise,
  };
}

function mapCartRow(row: {
  id: string;
  variantId: string;
  productId: string;
  title: string;
  slug: string;
  brand: string;
  sku: string;
  attributes: Record<string, string>;
  images: string[];
  mrpPaise: number;
  sellingPricePaise: number;
  quantity: number;
  availableQty: number | null;
  savedForLater: boolean;
  sellerName: string;
}): CartItemResponse {
  const availableQty = row.availableQty ?? 0;
  const discountPercent =
    row.mrpPaise > 0
      ? Math.max(0, Math.round(((row.mrpPaise - row.sellingPricePaise) / row.mrpPaise) * 100))
      : 0;

  return {
    id: row.id,
    variantId: row.variantId,
    productId: row.productId,
    title: row.title,
    slug: row.slug,
    brand: row.brand,
    sku: row.sku,
    attributes: row.attributes ?? {},
    imageUrl: row.images[0] ?? "https://placehold.co/300x300/png?text=Kart",
    mrpPaise: row.mrpPaise,
    sellingPricePaise: row.sellingPricePaise,
    discountPercent,
    quantity: row.quantity,
    availableQty,
    inStock: availableQty > 0,
    savedForLater: row.savedForLater,
    sellerName: row.sellerName,
  };
}

export const cartService = {
  async getCart(userId: string): Promise<CartResponse> {
    const cartId = await cartRepository.getOrCreateCartId(userId);
    const rows = await cartRepository.findCartItemsWithDetails(cartId);
    const mapped = rows.map(mapCartRow);

    const items = mapped.filter((i) => !i.savedForLater);
    const savedItems = mapped.filter((i) => i.savedForLater);

    return {
      items,
      savedItems,
      summary: computeSummary(items),
    };
  },

  async previewGuestCart(guestItems: MergeCartRequest["items"]): Promise<CartResponse> {
    if (guestItems.length === 0) {
      return { items: [], savedItems: [], summary: computeSummary([]) };
    }

    const variantIds = guestItems.map((i) => i.variantId);
    const rows = await cartRepository.findVariantsByIds(variantIds);
    const rowMap = new Map(rows.map((r) => [r.variantId, r]));

    const items: CartItemResponse[] = [];
    for (const reqItem of guestItems) {
      const row = rowMap.get(reqItem.variantId);
      if (!row || !row.isActive) continue;
      const available = row.availableQty ?? 0;
      if (available <= 0) continue;

      const qty = Math.min(reqItem.quantity, available, 10);
      items.push(
        mapCartRow({
          id: row.variantId,
          ...row,
          quantity: qty,
          savedForLater: false,
        })
      );
    }

    return {
      items,
      savedItems: [],
      summary: computeSummary(items),
    };
  },

  async addItem(userId: string, input: AddToCartRequest): Promise<CartResponse> {
    const stockRow = await cartRepository.findVariantStock(input.variantId);
    if (!stockRow || !stockRow.isActive) {
      throw AppError.notFound("Product variant not found");
    }

    const available = stockRow.availableQty ?? 0;
    if (available <= 0) {
      throw AppError.conflict("Product is currently out of stock");
    }

    const cartId = await cartRepository.getOrCreateCartId(userId);
    const existing = await cartRepository.findCartItemByVariant(cartId, input.variantId);

    if (existing) {
      const nextQty = existing.savedForLater ? input.quantity : existing.quantity + input.quantity;
      if (nextQty > available) {
        throw AppError.conflict(`Only ${available} unit(s) available in stock`);
      }
      if (nextQty > 10) {
        throw AppError.badRequest("Maximum 10 units allowed per item");
      }
      await cartRepository.updateCartItem(cartId, existing.id, {
        quantity: nextQty,
        savedForLater: false,
      });
    } else {
      if (input.quantity > available) {
        throw AppError.conflict(`Only ${available} unit(s) available in stock`);
      }
      await cartRepository.insertCartItem(cartId, input.variantId, input.quantity);
    }

    return this.getCart(userId);
  },

  async updateItem(
    userId: string,
    itemId: string,
    input: UpdateCartItemRequest
  ): Promise<CartResponse> {
    const cartId = await cartRepository.getOrCreateCartId(userId);
    const existing = await cartRepository.findCartItemById(cartId, itemId);
    if (!existing) {
      throw AppError.notFound("Cart item not found");
    }

    if (typeof input.quantity === "number") {
      const stockRow = await cartRepository.findVariantStock(existing.variantId);
      const available = stockRow?.availableQty ?? 0;
      if (input.quantity > available) {
        throw AppError.conflict(`Only ${available} unit(s) available in stock`);
      }
    }

    await cartRepository.updateCartItem(cartId, itemId, {
      quantity: input.quantity,
      savedForLater: input.savedForLater,
    });

    return this.getCart(userId);
  },

  async removeItem(userId: string, itemId: string): Promise<CartResponse> {
    const cartId = await cartRepository.getOrCreateCartId(userId);
    const deleted = await cartRepository.deleteCartItem(cartId, itemId);
    if (!deleted) {
      throw AppError.notFound("Cart item not found");
    }
    return this.getCart(userId);
  },

  async mergeGuestCart(userId: string, input: MergeCartRequest): Promise<CartResponse> {
    const cartId = await cartRepository.getOrCreateCartId(userId);

    for (const guestItem of input.items) {
      const stockRow = await cartRepository.findVariantStock(guestItem.variantId);
      if (!stockRow || !stockRow.isActive) continue;
      const available = stockRow.availableQty ?? 0;
      if (available <= 0) continue;

      const existing = await cartRepository.findCartItemByVariant(cartId, guestItem.variantId);
      if (existing) {
        const mergedQty = Math.min(existing.quantity + guestItem.quantity, available, 10);
        await cartRepository.updateCartItem(cartId, existing.id, {
          quantity: mergedQty,
          savedForLater: false,
        });
      } else {
        const cappedQty = Math.min(guestItem.quantity, available, 10);
        await cartRepository.insertCartItem(cartId, guestItem.variantId, cappedQty);
      }
    }

    return this.getCart(userId);
  },
};
