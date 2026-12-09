import { z } from "zod";

export const CartItemResponseSchema = z.object({
  id: z.string().uuid(),
  variantId: z.string().uuid(),
  productId: z.string().uuid(),
  title: z.string(),
  slug: z.string(),
  brand: z.string(),
  sku: z.string(),
  attributes: z.record(z.string(), z.string()),
  imageUrl: z.string(),
  mrpPaise: z.number().int().nonnegative(),
  sellingPricePaise: z.number().int().nonnegative(),
  discountPercent: z.number().int().min(0).max(100),
  quantity: z.number().int().positive(),
  availableQty: z.number().int().nonnegative(),
  inStock: z.boolean(),
  savedForLater: z.boolean(),
  sellerName: z.string(),
});
export type CartItemResponse = z.infer<typeof CartItemResponseSchema>;

export const CartPriceSummarySchema = z.object({
  itemCount: z.number().int().nonnegative(),
  totalMrpPaise: z.number().int().nonnegative(),
  totalDiscountPaise: z.number().int().nonnegative(),
  deliveryFeePaise: z.number().int().nonnegative(),
  totalPayablePaise: z.number().int().nonnegative(),
  totalSavingsPaise: z.number().int().nonnegative(),
});
export type CartPriceSummary = z.infer<typeof CartPriceSummarySchema>;

export const CartResponseSchema = z.object({
  items: z.array(CartItemResponseSchema),
  savedItems: z.array(CartItemResponseSchema),
  summary: CartPriceSummarySchema,
});
export type CartResponse = z.infer<typeof CartResponseSchema>;

export const AddToCartRequestSchema = z.object({
  variantId: z.string().uuid(),
  quantity: z.coerce.number().int().min(1).max(10).default(1),
});
export type AddToCartRequest = z.infer<typeof AddToCartRequestSchema>;

export const UpdateCartItemRequestSchema = z
  .object({
    quantity: z.coerce.number().int().min(1).max(10).optional(),
    savedForLater: z.boolean().optional(),
  })
  .refine((v) => v.quantity !== undefined || v.savedForLater !== undefined, {
    message: "Provide quantity or savedForLater",
  });
export type UpdateCartItemRequest = z.infer<typeof UpdateCartItemRequestSchema>;

export const MergeCartRequestSchema = z.object({
  items: z
    .array(
      z.object({
        variantId: z.string().uuid(),
        quantity: z.coerce.number().int().min(1).max(10),
      })
    )
    .max(50),
});
export type MergeCartRequest = z.infer<typeof MergeCartRequestSchema>;
