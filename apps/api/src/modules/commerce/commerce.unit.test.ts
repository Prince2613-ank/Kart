import { describe, expect, it } from "vitest";
import { computeCouponDiscountPaise } from "./commerce.service.js";

describe("server-side coupon calculation", () => {
  const percentCoupon = {
    code: "KART10",
    title: "10% Instant Coupon",
    description: "Save 10% up to ₹2,000",
    discountType: "PERCENT",
    discountValue: 10,
    maxDiscountPaise: 200000,
    minOrderPaise: 99900,
    isActive: true,
  };

  const flatCoupon = {
    code: "FESTIVE500",
    title: "Flat ₹500 Off",
    description: "Min order ₹4,999",
    discountType: "FLAT",
    discountValue: 50000,
    maxDiscountPaise: 50000,
    minOrderPaise: 499900,
    isActive: true,
  };

  it("caps percent coupons at maxDiscountPaise and enforces minOrderPaise", () => {
    expect(computeCouponDiscountPaise(percentCoupon, 50000)).toBe(0);
    expect(computeCouponDiscountPaise(percentCoupon, 100000)).toBe(10000);
    expect(computeCouponDiscountPaise(percentCoupon, 5000000)).toBe(200000);
  });

  it("applies flat discounts only above threshold and never exceeds subtotal", () => {
    expect(computeCouponDiscountPaise(flatCoupon, 400000)).toBe(0);
    expect(computeCouponDiscountPaise(flatCoupon, 600000)).toBe(50000);
    expect(computeCouponDiscountPaise({ ...flatCoupon, isActive: false }, 600000)).toBe(0);
  });
});
