import type { UpdateProfileRequest, ValidateCouponResponse } from "@kart/shared";
import { and, desc, eq } from "drizzle-orm";
import { AppError } from "../../common/errors/AppError.js";
import { db } from "../../db/client.js";
import {
  categories,
  coupons,
  inventory,
  products,
  productVariants,
  users,
  wishlists,
} from "../../db/schema/index.js";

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
    const rows = await db
      .select({
        code: coupons.code,
        title: coupons.title,
        description: coupons.description,
        discountType: coupons.discountType,
        discountValue: coupons.discountValue,
        maxDiscountPaise: coupons.maxDiscountPaise,
        minOrderPaise: coupons.minOrderPaise,
      })
      .from(coupons)
      .where(eq(coupons.isActive, true));

    return rows.map((r) => ({
      ...r,
      discountType: r.discountType as "PERCENT" | "FLAT",
    }));
  },

  async validateCoupon(codeRaw: string, subtotalPaise: number): Promise<ValidateCouponResponse> {
    const code = codeRaw.trim().toUpperCase();
    const coupon = await db.query.coupons.findFirst({
      where: and(eq(coupons.code, code), eq(coupons.isActive, true)),
    });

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
    const rows = await db
      .select({
        wishlistId: wishlists.id,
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
        addedAt: wishlists.createdAt,
      })
      .from(wishlists)
      .innerJoin(productVariants, eq(wishlists.variantId, productVariants.id))
      .innerJoin(products, eq(productVariants.productId, products.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .leftJoin(inventory, eq(inventory.variantId, productVariants.id))
      .where(eq(wishlists.userId, userId))
      .orderBy(desc(wishlists.createdAt));

    const items = rows.map((r) => {
      const discountPercent =
        r.mrpPaise > 0
          ? Math.max(0, Math.round(((r.mrpPaise - r.sellingPricePaise) / r.mrpPaise) * 100))
          : 0;
      return {
        wishlistId: r.wishlistId,
        variantId: r.variantId,
        addedAt: r.addedAt.toISOString(),
        product: {
          variantId: r.variantId,
          productId: r.productId,
          title: r.title,
          slug: r.slug,
          brand: r.brand,
          categorySlug: r.categorySlug,
          mrpPaise: r.mrpPaise,
          sellingPricePaise: r.sellingPricePaise,
          discountPercent,
          imageUrl: r.images[0] ?? "/images/products/iph16-blk.jpg",
          ratingAvg: r.ratingAvg,
          ratingCount: r.ratingCount,
          isAssured: r.isAssured,
          inStock: (r.availableQty ?? 0) > 0,
        },
      };
    });

    return {
      items,
      variantIds: items.map((i) => i.variantId),
    };
  },

  async toggleWishlist(userId: string, variantId: string) {
    const variant = await db.query.productVariants.findFirst({
      where: eq(productVariants.id, variantId),
    });
    if (!variant) {
      throw AppError.notFound("Product variant not found");
    }

    const existing = await db.query.wishlists.findFirst({
      where: and(eq(wishlists.userId, userId), eq(wishlists.variantId, variantId)),
    });

    let wishlisted = false;
    if (existing) {
      await db.delete(wishlists).where(eq(wishlists.id, existing.id));
      wishlisted = false;
    } else {
      await db.insert(wishlists).values({ userId, variantId });
      wishlisted = true;
    }

    const remaining = await db
      .select({ variantId: wishlists.variantId })
      .from(wishlists)
      .where(eq(wishlists.userId, userId));

    return {
      wishlisted,
      variantIds: remaining.map((r) => r.variantId),
    };
  },

  async updateProfile(userId: string, input: UpdateProfileRequest) {
    const cleanPhone = input.phone?.trim() ? input.phone.trim() : null;
    try {
      const [updated] = await db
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
      };
    } catch (err) {
      if (typeof err === "object" && err !== null && "code" in err && err.code === "23505") {
        throw AppError.conflict("That mobile number is already linked to another account");
      }
      throw err;
    }
  },
};
