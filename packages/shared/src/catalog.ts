import { z } from "zod";
import { ProductCardSummarySchema } from "./widgets.js";

export const VariantSellerSchema = z.object({
  id: z.string().uuid(),
  storeName: z.string(),
  ratingAvg: z.string(),
  isVerified: z.boolean(),
});

export const ProductVariantDetailSchema = z.object({
  variantId: z.string().uuid(),
  sku: z.string(),
  title: z.string(),
  slug: z.string(),
  attributes: z.record(z.string(), z.string()),
  mrpPaise: z.number().int().nonnegative(),
  sellingPricePaise: z.number().int().nonnegative(),
  discountPercent: z.number().int().min(0).max(100),
  images: z.array(z.string()),
  availableQty: z.number().int().nonnegative(),
  inStock: z.boolean(),
  seller: VariantSellerSchema,
});
export type ProductVariantDetail = z.infer<typeof ProductVariantDetailSchema>;

export const ProductReviewSchema = z.object({
  id: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  title: z.string(),
  comment: z.string(),
  isVerifiedPurchase: z.boolean(),
  helpfulCount: z.number().int().nonnegative().default(0),
  authorName: z.string(),
  createdAt: z.string(),
});
export type ProductReview = z.infer<typeof ProductReviewSchema>;

export const ProductQuestionSchema = z.object({
  id: z.string().uuid(),
  question: z.string(),
  answer: z.string().nullable(),
  answeredByName: z.string().nullable(),
  helpfulCount: z.number().int().nonnegative().default(0),
  authorName: z.string(),
  createdAt: z.string(),
  answeredAt: z.string().nullable(),
});
export type ProductQuestion = z.infer<typeof ProductQuestionSchema>;

export const ProductDetailResponseSchema = z.object({
  product: z.object({
    id: z.string().uuid(),
    brand: z.string(),
    title: z.string(),
    slug: z.string(),
    description: z.string(),
    highlights: z.array(z.string()),
    specs: z.record(z.string(), z.record(z.string(), z.string())),
    ratingAvg: z.string(),
    ratingCount: z.number().int().nonnegative(),
    isAssured: z.boolean(),
    category: z.object({
      name: z.string(),
      slug: z.string(),
    }),
  }),
  activeVariant: ProductVariantDetailSchema,
  variants: z.array(ProductVariantDetailSchema),
  attributeOptions: z.record(z.string(), z.array(z.string())),
  offers: z.array(
    z.object({
      tag: z.string(),
      description: z.string(),
    })
  ),
  reviews: z.array(ProductReviewSchema),
  questions: z.array(ProductQuestionSchema).default([]),
  similarProducts: z.array(ProductCardSummarySchema).default([]),
});
export type ProductDetailResponse = z.infer<typeof ProductDetailResponseSchema>;

export const PincodeQuerySchema = z.object({
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter a valid 6-digit Indian pincode"),
  variantId: z.string().uuid().optional(),
});

export const PincodeServiceabilityResponseSchema = z.object({
  pincode: z.string(),
  serviceable: z.boolean(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  deliveryDays: z.number().int().nullable(),
  estimatedDateText: z.string().nullable(),
  codAvailable: z.boolean(),
  message: z.string(),
});
export type PincodeServiceabilityResponse = z.infer<typeof PincodeServiceabilityResponseSchema>;

export const CreateReviewRequestSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().min(3).max(160),
  comment: z.string().trim().min(5).max(2000),
});
export type CreateReviewRequest = z.infer<typeof CreateReviewRequestSchema>;
