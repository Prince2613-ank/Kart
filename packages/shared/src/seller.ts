import { z } from "zod";
import type { OrderStatusSchema } from "./index.js";

export const ALLOWED_MEDIA_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_MEDIA_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export const PresignUploadRequestSchema = z.object({
  fileName: z.string().trim().min(1).max(180),
  contentType: z.enum(ALLOWED_MEDIA_MIME_TYPES, {
    message: "Only JPEG, PNG, and WebP images are allowed",
  }),
  fileSizeBytes: z
    .number()
    .int()
    .positive()
    .max(MAX_MEDIA_FILE_BYTES, "Image must be 5 MB or smaller")
    .optional(),
});
export type PresignUploadRequest = z.infer<typeof PresignUploadRequestSchema>;

export const PresignUploadResponseSchema = z.object({
  uploadUrl: z.string().url(),
  objectKey: z.string().min(1),
  previewUrl: z.string().url(),
  expiresInSeconds: z.number().int().positive(),
});
export type PresignUploadResponse = z.infer<typeof PresignUploadResponseSchema>;

export const CreateSellerProductRequestSchema = z
  .object({
    categoryId: z.string().uuid("Select a valid category"),
    brand: z.string().trim().min(1, "Brand is required").max(100),
    title: z.string().trim().min(3, "Product title must be at least 3 chars").max(255),
    description: z.string().trim().min(10, "Description must be at least 10 chars").max(4000),
    highlights: z.array(z.string().trim().min(1).max(200)).max(12).default([]),
    specs: z.record(z.string(), z.record(z.string(), z.string())).default({}),
    isAssured: z.boolean().default(true),
    sku: z.string().trim().min(3, "SKU is required").max(80),
    variantTitle: z.string().trim().min(3, "Variant title is required").max(280),
    attributes: z.record(z.string(), z.string()).default({}),
    mrpPaise: z.number().int().positive(),
    sellingPricePaise: z.number().int().positive(),
    availableQty: z.number().int().min(0).max(100000),
    warehousePincode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Warehouse pincode must be 6 digits")
      .optional(),
    images: z.array(z.string().min(1)).max(8).default([]),
  })
  .refine((data) => data.mrpPaise >= data.sellingPricePaise, {
    message: "MRP must be greater than or equal to selling price",
    path: ["sellingPricePaise"],
  });
export type CreateSellerProductRequest = z.infer<typeof CreateSellerProductRequestSchema>;

export const UpdateSellerVariantRequestSchema = z
  .object({
    title: z.string().trim().min(3).max(280).optional(),
    mrpPaise: z.number().int().positive().optional(),
    sellingPricePaise: z.number().int().positive().optional(),
    availableQty: z.number().int().min(0).max(100000).optional(),
    isActive: z.boolean().optional(),
    images: z.array(z.string().min(1)).max(8).optional(),
    attributes: z.record(z.string(), z.string()).optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "Provide at least one field to update",
  });
export type UpdateSellerVariantRequest = z.infer<typeof UpdateSellerVariantRequestSchema>;

export const SELLER_FULFILLMENT_TRANSITIONS = [
  "PACKED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export const AdvanceSellerOrderStatusSchema = z.object({
  nextStatus: z.enum(SELLER_FULFILLMENT_TRANSITIONS),
});
export type AdvanceSellerOrderStatusRequest = z.infer<typeof AdvanceSellerOrderStatusSchema>;

export interface SellerProfileDto {
  id: string;
  storeName: string;
  gstin: string | null;
  ratingAvg: string;
  isVerified: boolean;
  warehousePincode: string;
}

export interface SellerCategoryOption {
  id: string;
  name: string;
  slug: string;
}

export interface SellerVariantItemDto {
  variantId: string;
  productId: string;
  productTitle: string;
  productSlug: string;
  categoryName: string;
  brand: string;
  sku: string;
  title: string;
  slug: string;
  attributes: Record<string, string>;
  mrpPaise: number;
  sellingPricePaise: number;
  availableQty: number;
  reservedQty: number;
  isActive: boolean;
  images: string[];
  createdAt: string;
}

export interface SellerOrderItemRowDto {
  orderItemId: string;
  orderId: string;
  orderNumber: string;
  orderStatus: z.infer<typeof OrderStatusSchema>;
  itemStatus: z.infer<typeof OrderStatusSchema>;
  variantId: string;
  sku: string;
  titleSnapshot: string;
  attributesSnapshot: Record<string, string>;
  unitPricePaise: number;
  quantity: number;
  addressSnapshot: Record<string, string>;
  createdAt: string;
}

export interface SellerDashboardResponse {
  seller: SellerProfileDto;
  stats: {
    totalVariants: number;
    activeVariants: number;
    lowStockCount: number;
    pendingFulfillmentOrders: number;
    totalRevenuePaise: number;
  };
  categories: SellerCategoryOption[];
  lowStockVariants: SellerVariantItemDto[];
}

export interface SellerClickHouseAnalytics {
  totalProductViews: number;
  totalSearchQueries: number;
  confirmedOrdersGmvPaise: number;
  confirmedUnits: number;
  topSearchTerms: Array<{ query: string; hits: number }>;
}
