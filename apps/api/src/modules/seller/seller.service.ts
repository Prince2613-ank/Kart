import crypto from "node:crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type {
  AdvanceSellerOrderStatusRequest,
  CreateSellerProductRequest,
  PresignUploadRequest,
  PresignUploadResponse,
  ProcessReturnRequest,
  SellerDashboardResponse,
  UpdateSellerVariantRequest,
  UserRole,
} from "@kart/shared";
import { AppError } from "../../common/errors/AppError.js";
import { env } from "../../config/env.js";
import { getSellerClickHouseStats } from "../../db/clickhouse.js";
import { ensureMediaBucketReady, s3Client, valkey } from "../../lib/clients.js";
import { kartQueue } from "../../lib/queue.js";
import { SEARCH_CACHE_VERSION_KEY } from "../search/search.indexer.js";
import { sellerRepository } from "./seller.repository.js";

const MIME_TO_EXT: Record<PresignUploadRequest["contentType"], string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const VALID_NEXT_TRANSITIONS: Record<string, Set<string>> = {
  CONFIRMED: new Set(["PACKED"]),
  PACKED: new Set(["SHIPPED"]),
  SHIPPED: new Set(["OUT_FOR_DELIVERY"]),
  OUT_FOR_DELIVERY: new Set(["DELIVERED"]),
};

const PENDING_FULFILLMENT_STATUSES = new Set([
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
]);
const EXCLUDED_REVENUE_STATUSES = new Set(["CREATED", "PAYMENT_PENDING", "CANCELLED", "REFUNDED"]);

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

/** Builds an imgproxy WebP URL backed by SeaweedFS S3 object storage. */
export function buildImgproxyUrl(objectKey: string, width = 800, height = 800): string {
  const cleanKey = objectKey.replace(/^\/+/, "");
  return `${env.IMGPROXY_URL}/unsafe/rs:fit:${width}:${height}/plain/s3://${env.S3_BUCKET}/${cleanKey}@webp`;
}

function normalizeImageEntries(images: string[]): string[] {
  return images.map((entry) => {
    const trimmed = entry.trim();
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      return trimmed;
    }
    return buildImgproxyUrl(trimmed);
  });
}

async function resolveSellerForUser(userId: string, role: UserRole) {
  const seller =
    (await sellerRepository.findSellerByUserId(userId)) ??
    (role === "ADMIN" ? await sellerRepository.findFirstSeller() : null);

  if (!seller) {
    throw AppError.forbidden("No active seller storefront profile is linked to this account");
  }
  return seller;
}

async function invalidateCatalogAndQueueSearchSync(variantId: string, slugs: string[]) {
  const uniqueSlugs = Array.from(new Set(slugs.filter((s) => s.length > 0)));
  if (valkey.status === "wait") await valkey.connect();

  const cacheKeys = uniqueSlugs.map((slug) => `product:${slug}`);
  await Promise.all([
    cacheKeys.length > 0 ? valkey.del(...cacheKeys) : Promise.resolve(0),
    valkey.incr(SEARCH_CACHE_VERSION_KEY),
    kartQueue.add("sync-search-variant", {
      type: "SYNC_SEARCH_VARIANT",
      variantId,
    }),
  ]);
}

function isUniqueConstraintError(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === "23505";
}

export const sellerService = {
  async getDashboard(userId: string, role: UserRole): Promise<SellerDashboardResponse> {
    const seller = await resolveSellerForUser(userId, role);
    const [variants, ordersList, categoryList] = await Promise.all([
      sellerRepository.listVariantsBySeller(seller.id),
      sellerRepository.listOrdersForSeller(seller.id),
      sellerRepository.listCategories(),
    ]);

    const lowStockVariants = variants.filter((v) => v.isActive && v.availableQty <= 5);
    const distinctPendingOrders = new Set(
      ordersList.filter((o) => PENDING_FULFILLMENT_STATUSES.has(o.itemStatus)).map((o) => o.orderId)
    );
    const totalRevenuePaise = ordersList
      .filter((o) => !EXCLUDED_REVENUE_STATUSES.has(o.itemStatus))
      .reduce((sum, o) => sum + o.unitPricePaise * o.quantity, 0);

    return {
      seller: {
        id: seller.id,
        storeName: seller.storeName,
        gstin: seller.gstin,
        ratingAvg: seller.ratingAvg,
        isVerified: seller.isVerified,
        warehousePincode: seller.warehousePincode,
      },
      stats: {
        totalVariants: variants.length,
        activeVariants: variants.filter((v) => v.isActive).length,
        lowStockCount: lowStockVariants.length,
        pendingFulfillmentOrders: distinctPendingOrders.size,
        totalRevenuePaise,
      },
      categories: categoryList,
      lowStockVariants: lowStockVariants.slice(0, 8),
    };
  },

  async getAnalytics(userId: string, role: UserRole) {
    const seller = await resolveSellerForUser(userId, role);
    return getSellerClickHouseStats(seller.id);
  },

  async listProducts(userId: string, role: UserRole) {
    const seller = await resolveSellerForUser(userId, role);
    return sellerRepository.listVariantsBySeller(seller.id);
  },

  async createPresignedMediaUpload(
    userId: string,
    role: UserRole,
    input: PresignUploadRequest
  ): Promise<PresignUploadResponse> {
    const seller = await resolveSellerForUser(userId, role);
    await ensureMediaBucketReady();

    const ext = MIME_TO_EXT[input.contentType];
    const objectKey = `products/${seller.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const expiresInSeconds = 60;

    const uploadUrl = await getSignedUrl(
      s3Client,
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: objectKey,
        ContentType: input.contentType,
      }),
      { expiresIn: expiresInSeconds }
    );

    return {
      uploadUrl,
      objectKey,
      previewUrl: buildImgproxyUrl(objectKey),
      expiresInSeconds,
    };
  },

  async createProduct(userId: string, role: UserRole, input: CreateSellerProductRequest) {
    const seller = await resolveSellerForUser(userId, role);
    const category = await sellerRepository.findCategoryById(input.categoryId);
    if (!category) {
      throw AppError.badRequest("Selected category does not exist");
    }

    const suffix = crypto.randomUUID().slice(0, 6);
    const baseProductSlug = slugify(input.title) || "product";
    const baseVariantSlug = slugify(input.variantTitle) || "variant";
    const productSlug = `${baseProductSlug}-${suffix}`;
    const variantSlug = `${baseVariantSlug}-${suffix}`;

    try {
      const created = await sellerRepository.createProductAndVariant({
        sellerId: seller.id,
        categoryId: category.id,
        brand: input.brand,
        title: input.title,
        productSlug,
        description: input.description,
        highlights: input.highlights,
        specs: input.specs,
        isAssured: input.isAssured,
        sku: input.sku.toUpperCase(),
        variantTitle: input.variantTitle,
        variantSlug,
        attributes: input.attributes,
        mrpPaise: input.mrpPaise,
        sellingPricePaise: input.sellingPricePaise,
        availableQty: input.availableQty,
        warehousePincode: input.warehousePincode ?? seller.warehousePincode,
        images: normalizeImageEntries(input.images),
      });

      await invalidateCatalogAndQueueSearchSync(created.variant.id, [
        created.product.slug,
        created.variant.slug,
      ]);

      return {
        productId: created.product.id,
        variantId: created.variant.id,
        productSlug: created.product.slug,
        variantSlug: created.variant.slug,
        sku: created.variant.sku,
      };
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw AppError.conflict(`SKU '${input.sku.toUpperCase()}' already exists`);
      }
      throw err;
    }
  },

  async updateVariant(
    userId: string,
    role: UserRole,
    variantId: string,
    input: UpdateSellerVariantRequest
  ) {
    const seller = await resolveSellerForUser(userId, role);
    const existing = await sellerRepository.findVariantOwnershipAndSlugs(variantId);

    if (!existing) {
      throw AppError.notFound("Variant not found");
    }
    if (existing.sellerId !== seller.id) {
      throw AppError.forbidden("You do not have permission to modify another seller's SKU");
    }

    const nextMrp = input.mrpPaise ?? existing.mrpPaise;
    const nextSelling = input.sellingPricePaise ?? existing.sellingPricePaise;
    if (nextMrp < nextSelling) {
      throw AppError.badRequest("MRP must be greater than or equal to selling price");
    }

    const updated = await sellerRepository.updateVariantForSeller(seller.id, variantId, {
      ...input,
      images: input.images ? normalizeImageEntries(input.images) : undefined,
    });

    await invalidateCatalogAndQueueSearchSync(variantId, updated.slugsToInvalidate);
    return updated.variant;
  },

  async listOrders(userId: string, role: UserRole) {
    const seller = await resolveSellerForUser(userId, role);
    return sellerRepository.listOrdersForSeller(seller.id);
  },

  async advanceOrderItemStatus(
    userId: string,
    role: UserRole,
    orderItemId: string,
    input: AdvanceSellerOrderStatusRequest
  ) {
    const seller = await resolveSellerForUser(userId, role);
    const existingItem = await sellerRepository.findOrderItemById(orderItemId);

    if (!existingItem) {
      throw AppError.notFound("Order item not found");
    }
    if (existingItem.sellerId !== seller.id) {
      throw AppError.forbidden("You do not have permission to update another seller's order");
    }

    const allowedNext = VALID_NEXT_TRANSITIONS[existingItem.status];
    if (!allowedNext || !allowedNext.has(input.nextStatus)) {
      throw AppError.conflict(
        `Cannot transition item from '${existingItem.status}' to '${input.nextStatus}'`
      );
    }

    return sellerRepository.advanceOrderItemStatusForSeller(
      seller.id,
      orderItemId,
      input.nextStatus
    );
  },

  async processReturn(
    userId: string,
    role: UserRole,
    orderItemId: string,
    input: ProcessReturnRequest
  ) {
    const seller = await resolveSellerForUser(userId, role);
    const existingItem = await sellerRepository.findOrderItemById(orderItemId);

    if (!existingItem) {
      throw AppError.notFound("Order item not found");
    }
    if (existingItem.sellerId !== seller.id) {
      throw AppError.forbidden("You do not have permission to process another seller's return");
    }
    if (existingItem.status !== "RETURN_REQUESTED") {
      throw AppError.conflict(`Order item is in '${existingItem.status}', not RETURN_REQUESTED`);
    }

    const res = await sellerRepository.processReturnForSeller(
      seller.id,
      orderItemId,
      input.action === "APPROVE"
    );

    if (input.action === "APPROVE" && res) {
      await kartQueue.add("sync-search-variant", {
        type: "SYNC_SEARCH_VARIANT",
        variantId: res.variantId,
      });
    }

    return res;
  },
};
