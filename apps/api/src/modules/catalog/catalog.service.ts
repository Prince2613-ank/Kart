import type {
  CreateReviewRequest,
  PincodeServiceabilityResponse,
  ProductDetailResponse,
  ProductVariantDetail,
} from "@kart/shared";
import { AppError } from "../../common/errors/AppError.js";
import { valkey } from "../../lib/clients.js";
import { catalogRepository } from "./catalog.repository.js";

const PRODUCT_CACHE_TTL = 60;
const PINCODE_CACHE_TTL = 300;

function formatEstimatedDelivery(deliveryDays: number): string {
  const eta = new Date();
  eta.setDate(eta.getDate() + deliveryDays);
  const formatted = eta.toLocaleDateString("en-IN", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  return `Delivery by ${formatted}`;
}

export const catalogService = {
  async getProductDetail(
    slug: string
  ): Promise<{ data: ProductDetailResponse; cacheHit: boolean }> {
    const cacheKey = `product:${slug}`;
    if (valkey.status === "wait") await valkey.connect();

    const cached = await valkey.get(cacheKey);
    if (cached) {
      return {
        data: JSON.parse(cached) as ProductDetailResponse,
        cacheHit: true,
      };
    }

    const raw = await catalogRepository.findProductDetailBySlug(slug);
    if (!raw) {
      throw AppError.notFound(`Product '${slug}' not found`);
    }

    const variants: ProductVariantDetail[] = raw.variants.map((v) => {
      const availableQty = v.availableQty ?? 0;
      const discountPercent =
        v.mrpPaise > 0
          ? Math.max(0, Math.round(((v.mrpPaise - v.sellingPricePaise) / v.mrpPaise) * 100))
          : 0;
      return {
        variantId: v.variantId,
        sku: v.sku,
        title: v.title,
        slug: v.slug,
        attributes: v.attributes ?? {},
        mrpPaise: v.mrpPaise,
        sellingPricePaise: v.sellingPricePaise,
        discountPercent,
        images: v.images.length > 0 ? v.images : ["https://placehold.co/600x600/png?text=Kart"],
        availableQty,
        inStock: availableQty > 0,
        seller: {
          id: v.sellerId,
          storeName: v.sellerStoreName,
          ratingAvg: v.sellerRatingAvg,
          isVerified: v.sellerIsVerified,
        },
      };
    });

    const activeVariant = variants.find((v) => v.variantId === raw.activeVariantId) ?? variants[0]!;

    const attributeOptions: Record<string, string[]> = {};
    for (const variant of variants) {
      for (const [attrKey, attrVal] of Object.entries(variant.attributes)) {
        const list = attributeOptions[attrKey] ?? [];
        if (!list.includes(attrVal)) list.push(attrVal);
        attributeOptions[attrKey] = list;
      }
    }

    const data: ProductDetailResponse = {
      product: {
        id: raw.product.id,
        brand: raw.product.brand,
        title: raw.product.title,
        slug: raw.product.slug,
        description: raw.product.description,
        highlights: raw.product.highlights,
        specs: raw.product.specs,
        ratingAvg: raw.product.ratingAvg,
        ratingCount: raw.product.ratingCount,
        isAssured: raw.product.isAssured,
        category: {
          name: raw.product.categoryName,
          slug: raw.product.categorySlug,
        },
      },
      activeVariant,
      variants,
      attributeOptions,
      offers: [
        {
          tag: "Bank Offer",
          description: "10% Instant Discount on HDFC Bank Credit Card EMI Txns, up to ₹1,500",
        },
        {
          tag: "Special Price",
          description: "Get extra discount included in the current selling price",
        },
        {
          tag: "No Cost EMI",
          description: "Available on orders above ₹3,000 with major bank cards",
        },
      ],
      reviews: raw.reviews.map((r) => ({
        id: r.id,
        rating: r.rating,
        title: r.title,
        comment: r.comment,
        isVerifiedPurchase: r.isVerifiedPurchase,
        authorName: r.authorName ?? r.authorEmail.split("@")[0] ?? "Kart Customer",
        createdAt: r.createdAt.toISOString(),
      })),
    };

    await valkey.set(cacheKey, JSON.stringify(data), "EX", PRODUCT_CACHE_TTL);

    return { data, cacheHit: false };
  },

  async checkServiceability(
    pincode: string
  ): Promise<{ data: PincodeServiceabilityResponse; cacheHit: boolean }> {
    const cacheKey = `pincode:${pincode}`;
    if (valkey.status === "wait") await valkey.connect();

    const cached = await valkey.get(cacheKey);
    if (cached) {
      return {
        data: JSON.parse(cached) as PincodeServiceabilityResponse,
        cacheHit: true,
      };
    }

    const row = await catalogRepository.findPincode(pincode);
    const data: PincodeServiceabilityResponse = row
      ? {
          pincode: row.pincode,
          serviceable: true,
          city: row.city,
          state: row.state,
          deliveryDays: row.deliveryDays,
          estimatedDateText: formatEstimatedDelivery(row.deliveryDays),
          codAvailable: row.codAvailable,
          message: `Deliverable to ${row.city}, ${row.state}`,
        }
      : {
          pincode,
          serviceable: false,
          city: null,
          state: null,
          deliveryDays: null,
          estimatedDateText: null,
          codAvailable: false,
          message: `Currently out of delivery zone for pincode ${pincode}`,
        };

    await valkey.set(cacheKey, JSON.stringify(data), "EX", PINCODE_CACHE_TTL);
    return { data, cacheHit: false };
  },

  async addReview(productId: string, userId: string, input: CreateReviewRequest) {
    const result = await catalogRepository.createReview(productId, userId, input);
    if (!result) {
      throw AppError.notFound("Product not found");
    }

    if (valkey.status === "wait") await valkey.connect();
    const cacheKeys = result.slugsToInvalidate.map((s) => `product:${s}`);
    if (cacheKeys.length > 0) {
      await valkey.del(...cacheKeys);
    }

    return result.review;
  },
};
