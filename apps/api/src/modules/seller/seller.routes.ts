import {
  AdvanceSellerOrderStatusSchema,
  CreateSellerProductRequestSchema,
  PresignUploadRequestSchema,
  ProcessReturnRequestSchema,
  UpdateSellerVariantRequestSchema,
} from "@kart/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireRole, requireScope } from "../../common/middleware/authGuard.js";
import { sellerService } from "./seller.service.js";

const VariantParamsSchema = z.object({
  variantId: z.string().uuid("Invalid variant ID"),
});

const OrderItemParamsSchema = z.object({
  orderItemId: z.string().uuid("Invalid order item ID"),
});

export async function sellerRoutes(app: FastifyInstance) {
  const sellerGuard = requireRole("SELLER", "ADMIN");

  app.get("/api/v1/seller/dashboard", { preHandler: [sellerGuard] }, async (req) => {
    return sellerService.getDashboard(req.authUser!.id, req.authUser!.role);
  });

  app.get("/api/v1/seller/analytics", { preHandler: [sellerGuard] }, async (req) => {
    return sellerService.getAnalytics(req.authUser!.id, req.authUser!.role);
  });

  app.get("/api/v1/seller/products", { preHandler: [sellerGuard] }, async (req) => {
    const variants = await sellerService.listProducts(req.authUser!.id, req.authUser!.role);
    return { variants };
  });

  app.post("/api/v1/seller/media/presign", { preHandler: [sellerGuard] }, async (req, reply) => {
    const body = PresignUploadRequestSchema.parse(req.body);
    const result = await sellerService.createPresignedMediaUpload(
      req.authUser!.id,
      req.authUser!.role,
      body
    );
    return reply.code(201).send(result);
  });

  app.post(
    "/api/v1/seller/products",
    { preHandler: [sellerGuard, requireScope("catalog:write")] },
    async (req, reply) => {
      const body = CreateSellerProductRequestSchema.parse(req.body);
      const created = await sellerService.createProduct(req.authUser!.id, req.authUser!.role, body);
      return reply.code(201).send(created);
    }
  );

  app.patch("/api/v1/seller/variants/:variantId", { preHandler: [sellerGuard] }, async (req) => {
    const { variantId } = VariantParamsSchema.parse(req.params);
    const body = UpdateSellerVariantRequestSchema.parse(req.body);
    const variant = await sellerService.updateVariant(
      req.authUser!.id,
      req.authUser!.role,
      variantId,
      body
    );
    return { variant };
  });

  app.get(
    "/api/v1/seller/orders",
    { preHandler: [sellerGuard, requireScope("orders:read")] },
    async (req) => {
      const orders = await sellerService.listOrders(req.authUser!.id, req.authUser!.role);
      return { orders };
    }
  );

  app.patch(
    "/api/v1/seller/orders/:orderItemId/status",
    { preHandler: [sellerGuard, requireScope("orders:fulfill")] },
    async (req) => {
      const { orderItemId } = OrderItemParamsSchema.parse(req.params);
      const body = AdvanceSellerOrderStatusSchema.parse(req.body);
      return sellerService.advanceOrderItemStatus(
        req.authUser!.id,
        req.authUser!.role,
        orderItemId,
        body
      );
    }
  );

  app.post(
    "/api/v1/seller/orders/:orderItemId/refund",
    { preHandler: [sellerGuard] },
    async (req) => {
      const { orderItemId } = OrderItemParamsSchema.parse(req.params);
      const body = ProcessReturnRequestSchema.parse(req.body);
      return sellerService.processReturn(req.authUser!.id, req.authUser!.role, orderItemId, body);
    }
  );
}
