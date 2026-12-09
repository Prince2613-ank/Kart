import crypto from "node:crypto";
import type { UpdateProfileRequest, ValidateCouponResponse } from "@kart/shared";
import { eq, inArray } from "drizzle-orm";
import { AppError } from "../../common/errors/AppError.js";
import { identityDb, inventoryDb } from "../../db/client.js";
import { getMongoCollections } from "../../db/mongo.js";
import { users } from "../../db/schema/identity.js";
import { inventory } from "../../db/schema/inventory.js";

export interface CouponRecord {
  code: string;
  title: string;
  description: string;
  discountType: string;
  discountValue: number;
  maxDiscountPaise: number;
  minOrderPaise: number;
  isActive: boolean;
}

/** Computes exact server-side coupon discount in paise without mutating state. */
export function computeCouponDiscountPaise(
  coupon: CouponRecord,
  subtotalSellingPaise: number
): number {
  if (!coupon.isActive || subtotalSellingPaise < coupon.minOrderPaise) {
    return 0;
  }
  const rawDiscount =
    coupon.discountType === "PERCENT"
      ? Math.round((subtotalSellingPaise * coupon.discountValue) / 100)
      : coupon.discountValue;

  return Math.max(0, Math.min(rawDiscount, coupon.maxDiscountPaise, subtotalSellingPaise));
}

export const commerceService = {
  async listActiveCoupons() {
    const { coupons } = await getMongoCollections();
    const rows = await coupons.find({ isActive: true }).toArray();
    return rows.map((r) => ({
      code: r.code,
      title: r.title,
      description: r.description,
      discountType: r.discountType as "PERCENT" | "FLAT",
      discountValue: r.discountValue,
      maxDiscountPaise: r.maxDiscountPaise,
      minOrderPaise: r.minOrderPaise,
    }));
  },

  async validateCoupon(codeRaw: string, subtotalPaise: number): Promise<ValidateCouponResponse> {
    const code = codeRaw.trim().toUpperCase();
    const { coupons } = await getMongoCollections();
    const coupon = await coupons.findOne({ code, isActive: true });

    if (!coupon) {
      return {
        valid: false,
        code,
        discountPaise: 0,
        title: "Invalid Coupon",
        message: `Coupon '${code}' is not valid or has expired`,
      };
    }

    if (subtotalPaise < coupon.minOrderPaise) {
      const minInr = Math.ceil(coupon.minOrderPaise / 100).toLocaleString("en-IN");
      return {
        valid: false,
        code: coupon.code,
        discountPaise: 0,
        title: coupon.title,
        message: `Add items worth ₹${minInr} total to apply ${coupon.code}`,
      };
    }

    const discountPaise = computeCouponDiscountPaise(coupon, subtotalPaise);
    return {
      valid: true,
      code: coupon.code,
      discountPaise,
      title: coupon.title,
      message: `${coupon.code} applied! You save ₹${Math.round(discountPaise / 100).toLocaleString("en-IN")}`,
    };
  },

  async listWishlist(userId: string) {
    const { wishlists, productVariants, products, categories } = await getMongoCollections();
    const wishlistDocs = await wishlists.find({ userId }).sort({ createdAt: -1 }).toArray();
    if (wishlistDocs.length === 0) {
      return { items: [], variantIds: [] };
    }

    const variantIds = wishlistDocs.map((w) => w.variantId);
    const [variantDocs, invRows] = await Promise.all([
      productVariants.find({ _id: { $in: variantIds } }).toArray(),
      inventoryDb.select().from(inventory).where(inArray(inventory.variantId, variantIds)),
    ]);

    const varMap = new Map(variantDocs.map((v) => [v._id, v]));
    const prodIds = Array.from(new Set(variantDocs.map((v) => v.productId)));
    const [prodDocs, catDocs] = await Promise.all([
      products.find({ _id: { $in: prodIds } }).toArray(),
      categories.find({}).toArray(),
    ]);

    const prodMap = new Map(prodDocs.map((p) => [p._id, p]));
    const catMap = new Map(catDocs.map((c) => [c._id, c]));
    const invMap = new Map(invRows.map((i) => [i.variantId, i.availableQty]));

    const items = [];
    for (const w of wishlistDocs) {
      const v = varMap.get(w.variantId);
      if (!v) continue;
      const p = prodMap.get(v.productId);
      if (!p) continue;
      const c = catMap.get(p.categoryId);
      const discountPercent =
        v.mrpPaise > 0
          ? Math.max(0, Math.round(((v.mrpPaise - v.sellingPricePaise) / v.mrpPaise) * 100))
          : 0;

      items.push({
        wishlistId: w._id,
        variantId: v._id,
        addedAt: w.createdAt.toISOString(),
        product: {
          variantId: v._id,
          productId: p._id,
          title: v.title,
          slug: v.slug,
          brand: p.brand,
          categorySlug: c?.slug ?? "electronics",
          mrpPaise: v.mrpPaise,
          sellingPricePaise: v.sellingPricePaise,
          discountPercent,
          imageUrl: v.images[0] ?? "/images/products/iph16-blk.jpg",
          ratingAvg: p.ratingAvg,
          ratingCount: p.ratingCount,
          isAssured: p.isAssured,
          inStock: (invMap.get(v._id) ?? 0) > 0,
        },
      });
    }

    return {
      items,
      variantIds: items.map((i) => i.variantId),
    };
  },

  async toggleWishlist(userId: string, variantId: string) {
    const { wishlists, productVariants } = await getMongoCollections();
    const variant = await productVariants.findOne({ _id: variantId });
    if (!variant) {
      throw AppError.notFound("Product variant not found");
    }

    const existing = await wishlists.findOne({ userId, variantId });
    let wishlisted = false;
    if (existing) {
      await wishlists.deleteOne({ _id: existing._id });
      wishlisted = false;
    } else {
      await wishlists.insertOne({
        _id: crypto.randomUUID(),
        userId,
        variantId,
        createdAt: new Date(),
      });
      wishlisted = true;
    }

    const remaining = await wishlists.find({ userId }).project({ variantId: 1 }).toArray();
    return {
      wishlisted,
      variantIds: remaining.map((r) => String(r.variantId)),
    };
  },

  async updateProfile(userId: string, input: UpdateProfileRequest) {
    const cleanPhone = input.phone?.trim() ? input.phone.trim() : null;
    try {
      const [updated] = await identityDb
        .update(users)
        .set({
          name: input.name.trim(),
          phone: cleanPhone,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId))
        .returning();

      if (!updated) {
        throw AppError.notFound("User not found");
      }

      return {
        id: updated.id,
        email: updated.email,
        name: updated.name,
        phone: updated.phone,
        role: updated.role,
        hasPassword: Boolean(updated.passwordHash),
      };
    } catch (err) {
      if (typeof err === "object" && err !== null && "code" in err && err.code === "23505") {
        throw AppError.conflict("That mobile number is already linked to another account");
      }
      throw err;
    }
  },
};
