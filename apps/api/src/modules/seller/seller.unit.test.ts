import {
  AdvanceSellerOrderStatusSchema,
  CreateSellerProductRequestSchema,
  PresignUploadRequestSchema,
} from "@kart/shared";
import { describe, expect, it } from "vitest";
import { buildImgproxyUrl } from "./seller.service.js";

describe("seller domain validation & imgproxy URL builder", () => {
  it("builds an imgproxy WebP URL targeting SeaweedFS s3:// source", () => {
    const url = buildImgproxyUrl("products/seller-1/phone.png", 600, 600);
    expect(url).toMatch(/^http:\/\/localhost:8080\/unsafe\/rs:fit:600:600\/plain\/s3:\/\//);
    expect(url).toContain("products/seller-1/phone.png@webp");
  });

  it("enforces allowed MIME types and 5 MB max size for presigned uploads", () => {
    expect(
      PresignUploadRequestSchema.safeParse({
        fileName: "shoe.webp",
        contentType: "image/webp",
        fileSizeBytes: 1024 * 500,
      }).success
    ).toBe(true);

    expect(
      PresignUploadRequestSchema.safeParse({
        fileName: "invoice.pdf",
        contentType: "application/pdf",
      }).success
    ).toBe(false);

    expect(
      PresignUploadRequestSchema.safeParse({
        fileName: "huge.png",
        contentType: "image/png",
        fileSizeBytes: 6 * 1024 * 1024,
      }).success
    ).toBe(false);
  });

  it("rejects products where sellingPricePaise exceeds mrpPaise", () => {
    const base = {
      categoryId: "11111111-1111-4111-8111-111111111111",
      brand: "Sony",
      title: "Sony Headphones",
      description: "Wireless over-ear noise cancelling headphones.",
      sku: "SONY-100",
      variantTitle: "Sony Headphones Black",
      mrpPaise: 199900,
      sellingPricePaise: 249900,
      availableQty: 10,
    };

    expect(CreateSellerProductRequestSchema.safeParse(base).success).toBe(false);
    expect(
      CreateSellerProductRequestSchema.safeParse({ ...base, sellingPricePaise: 149900 }).success
    ).toBe(true);
  });

  it("validates allowed fulfillment status steps", () => {
    expect(AdvanceSellerOrderStatusSchema.safeParse({ nextStatus: "SHIPPED" }).success).toBe(true);
    expect(AdvanceSellerOrderStatusSchema.safeParse({ nextStatus: "CANCELLED" }).success).toBe(
      false
    );
  });
});
