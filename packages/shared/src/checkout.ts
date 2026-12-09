import { z } from "zod";

export const AddressTypeSchema = z.enum(["HOME", "WORK"]);

export const AddressSchema = z.object({
  id: z.string().uuid(),
  fullName: z.string(),
  phone: z.string(),
  pincode: z.string(),
  line1: z.string(),
  line2: z.string().nullable(),
  city: z.string(),
  state: z.string(),
  addressType: AddressTypeSchema,
  isDefault: z.boolean(),
});
export type AddressDto = z.infer<typeof AddressSchema>;

export const CreateAddressRequestSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z
    .string()
    .trim()
    .regex(/^(\+91)?[6-9]\d{9}$/, "Enter a valid 10-digit Indian phone number"),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter a valid 6-digit pincode"),
  line1: z.string().trim().min(5).max(255),
  line2: z.string().trim().max(255).optional(),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  addressType: AddressTypeSchema.default("HOME"),
  isDefault: z.boolean().default(false),
});
export type CreateAddressRequest = z.infer<typeof CreateAddressRequestSchema>;

export const PaymentMethodSchema = z.enum(["MOCK_UPI", "MOCK_CARD", "MOCK_NETBANKING", "COD"]);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const CheckoutRequestSchema = z.object({
  addressId: z.string().uuid(),
  paymentMethod: PaymentMethodSchema,
  couponCode: z.string().trim().max(40).optional(),
  buyerGstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/,
      "Enter a valid 15-char GSTIN"
    )
    .optional()
    .or(z.literal("")),
});
export type CheckoutRequest = z.infer<typeof CheckoutRequestSchema>;

export const CheckoutResponseSchema = z.object({
  orderId: z.string().uuid(),
  orderNumber: z.string(),
  status: z.string(),
  totalPaise: z.number().int().nonnegative(),
  paymentId: z.string().uuid(),
  gateway: PaymentMethodSchema,
  paymentUrl: z.string().nullable(),
  idempotentReplay: z.boolean().optional(),
});
export type CheckoutResponse = z.infer<typeof CheckoutResponseSchema>;

export const PaymentWebhookPayloadSchema = z.object({
  paymentId: z.string().uuid(),
  gatewayOrderId: z.string().min(1),
  gatewayPaymentId: z.string().min(1),
  status: z.enum(["SUCCESS", "FAILED"]),
  amountPaise: z.number().int().nonnegative(),
});
export type PaymentWebhookPayload = z.infer<typeof PaymentWebhookPayloadSchema>;

export const MockPaymentInfoSchema = z.object({
  paymentId: z.string().uuid(),
  orderId: z.string().uuid(),
  orderNumber: z.string(),
  gateway: PaymentMethodSchema,
  gatewayOrderId: z.string(),
  status: z.enum(["PENDING", "SUCCESS", "FAILED", "REFUNDED"]),
  orderStatus: z.string(),
  amountPaise: z.number().int().nonnegative(),
});
export type MockPaymentInfo = z.infer<typeof MockPaymentInfoSchema>;
