import { z } from "zod";

export const UserRoleSchema = z.enum(["CUSTOMER", "SELLER", "ADMIN"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const OrderStatusSchema = z.enum([
  "CREATED",
  "PAYMENT_PENDING",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
  "RETURN_REQUESTED",
  "REFUNDED",
]);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const WidgetTypeSchema = z.enum([
  "HERO_CAROUSEL",
  "CATEGORY_STRIP",
  "DEALS_ROW",
  "GRID_4X4",
  "BANK_OFFER_STRIP",
]);
export type WidgetType = z.infer<typeof WidgetTypeSchema>;

export const DependencyStatusSchema = z.object({
  status: z.enum(["up", "down"]),
  latencyMs: z.number().optional(),
  error: z.string().optional(),
});
export type DependencyStatus = z.infer<typeof DependencyStatusSchema>;

export const HealthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  service: z.string(),
  timestamp: z.string(),
  requestId: z.string(),
  dependencies: z.object({
    postgres: DependencyStatusSchema,
    valkey: DependencyStatusSchema,
    meilisearch: DependencyStatusSchema,
    s3: DependencyStatusSchema,
    mongodb: DependencyStatusSchema.optional(),
    clickhouse: DependencyStatusSchema.optional(),
    neo4j: DependencyStatusSchema.optional(),
  }),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const SendOtpRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  deviceId: z.string().trim().max(128).optional(),
  altchaPayload: z.string().min(8).optional(),
});
export type SendOtpRequest = z.infer<typeof SendOtpRequestSchema>;

export const VerifyOtpRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "OTP must be 6 digits"),
  name: z.string().trim().min(2).max(80).optional(),
  deviceId: z.string().trim().max(128).optional(),
});
export type VerifyOtpRequest = z.infer<typeof VerifyOtpRequestSchema>;

export const AuthUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string().nullable(),
  phone: z.string().nullable(),
  role: UserRoleSchema,
  hasPassword: z.boolean().optional(),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

export const AuthSessionResponseSchema = z.object({
  accessToken: z.string(),
  user: AuthUserSchema,
});
export type AuthSessionResponse = z.infer<typeof AuthSessionResponseSchema>;

export const KART_QUEUE_NAME = "kart-events";

export * from "./auth.js";
export * from "./widgets.js";
export * from "./search.js";
export * from "./catalog.js";
export * from "./cart.js";
export * from "./checkout.js";
export * from "./seller.js";
export * from "./commerce.js";

export type KartJobPayload = (
  | { type: "SEND_OTP_EMAIL"; email: string; otp: string }
  | { type: "ORDER_CONFIRMED"; orderId: string; userId: string }
  | { type: "SYNC_SEARCH_VARIANT"; variantId: string }
  | { type: "EXPIRE_UNPAID_ORDER"; orderId: string }
) & { _traceparent?: string };
