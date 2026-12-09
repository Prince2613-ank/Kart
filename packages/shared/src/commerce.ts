import { z } from "zod";
import { ProductCardSummarySchema } from "./widgets.js";

export const ToggleWishlistRequestSchema = z.object({
  variantId: z.string().uuid(),
});

export const WishlistItemSchema = z.object({
  wishlistId: z.string().uuid(),
  variantId: z.string().uuid(),
  addedAt: z.string(),
  product: ProductCardSummarySchema,
});
export type WishlistItemDto = z.infer<typeof WishlistItemSchema>;

export const CreateQuestionRequestSchema = z.object({
  question: z.string().trim().min(6, "Question must be at least 6 characters").max(300),
});
export type CreateQuestionRequest = z.infer<typeof CreateQuestionRequestSchema>;

export const AnswerQuestionRequestSchema = z.object({
  answer: z.string().trim().min(3, "Answer must be at least 3 characters").max(2000),
});
export type AnswerQuestionRequest = z.infer<typeof AnswerQuestionRequestSchema>;

export const CouponSchema = z.object({
  code: z.string(),
  title: z.string(),
  description: z.string(),
  discountType: z.enum(["PERCENT", "FLAT"]),
  discountValue: z.number().int().positive(),
  maxDiscountPaise: z.number().int().nonnegative(),
  minOrderPaise: z.number().int().nonnegative(),
});
export type CouponDto = z.infer<typeof CouponSchema>;

export const ValidateCouponRequestSchema = z.object({
  code: z.string().trim().min(2).max(40),
  subtotalPaise: z.coerce.number().int().nonnegative(),
});

export const ValidateCouponResponseSchema = z.object({
  valid: z.boolean(),
  code: z.string(),
  discountPaise: z.number().int().nonnegative(),
  title: z.string(),
  message: z.string(),
});
export type ValidateCouponResponse = z.infer<typeof ValidateCouponResponseSchema>;

export const UpdateProfileRequestSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 chars").max(120),
  phone: z
    .string()
    .trim()
    .regex(/^(\+91)?[6-9]\d{9}$/, "Enter a valid 10-digit Indian phone number")
    .optional()
    .or(z.literal("")),
});
export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequestSchema>;

export const ReturnOrderRequestSchema = z.object({
  reason: z.string().trim().min(5, "Provide a return reason (min 5 chars)").max(500),
});
export type ReturnOrderRequest = z.infer<typeof ReturnOrderRequestSchema>;

export const ProcessReturnRequestSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
});
export type ProcessReturnRequest = z.infer<typeof ProcessReturnRequestSchema>;
