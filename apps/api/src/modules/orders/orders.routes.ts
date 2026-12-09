import { ReturnOrderRequestSchema } from "@kart/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { verifyJwt } from "../../common/middleware/authGuard.js";
import { ordersService } from "./orders.service.js";

const OrderIdParamSchema = z.object({
  id: z.string().uuid(),
});

export async function ordersRoutes(app: FastifyInstance) {
  app.get("/api/v1/orders", { preHandler: verifyJwt }, async (req) => {
    const list = await ordersService.listUserOrders(req.authUser!.id);
    return { orders: list };
  });

  app.get("/api/v1/orders/:id", { preHandler: verifyJwt }, async (req) => {
    const { id } = OrderIdParamSchema.parse(req.params);
    return ordersService.getOrderDetail(req.authUser!.id, id);
  });

  app.post("/api/v1/orders/:id/cancel", { preHandler: verifyJwt }, async (req) => {
    const { id } = OrderIdParamSchema.parse(req.params);
    return ordersService.cancelOrder(req.authUser!.id, id);
  });

  app.post("/api/v1/orders/:id/return", { preHandler: verifyJwt }, async (req) => {
    const { id } = OrderIdParamSchema.parse(req.params);
    const body = ReturnOrderRequestSchema.parse(req.body);
    return ordersService.requestReturn(req.authUser!.id, id, body.reason);
  });

  app.get("/api/v1/orders/:id/invoice", { preHandler: verifyJwt }, async (req) => {
    const { id } = OrderIdParamSchema.parse(req.params);
    return ordersService.getInvoiceDownloadUrl(req.authUser!.id, id);
  });
}
