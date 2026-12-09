import {
  AddToCartRequestSchema,
  MergeCartRequestSchema,
  UpdateCartItemRequestSchema,
} from "@kart/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { verifyJwt } from "../../common/middleware/authGuard.js";
import { cartService } from "./cart.service.js";

const ItemIdParamSchema = z.object({
  itemId: z.string().uuid(),
});

export async function cartRoutes(app: FastifyInstance) {
  app.post("/api/v1/cart/preview", async (req, reply) => {
    const parsed = MergeCartRequestSchema.parse(req.body);
    const cart = await cartService.previewGuestCart(parsed.items);
    return reply.code(200).send(cart);
  });

  app.get("/api/v1/cart", { preHandler: verifyJwt }, async (req) => {
    return cartService.getCart(req.authUser!.id);
  });

  app.post("/api/v1/cart", { preHandler: verifyJwt }, async (req, reply) => {
    const body = AddToCartRequestSchema.parse(req.body);
    const cart = await cartService.addItem(req.authUser!.id, body);
    return reply.code(200).send(cart);
  });

  app.patch("/api/v1/cart/:itemId", { preHandler: verifyJwt }, async (req) => {
    const { itemId } = ItemIdParamSchema.parse(req.params);
    const body = UpdateCartItemRequestSchema.parse(req.body);
    return cartService.updateItem(req.authUser!.id, itemId, body);
  });

  app.delete("/api/v1/cart/:itemId", { preHandler: verifyJwt }, async (req) => {
    const { itemId } = ItemIdParamSchema.parse(req.params);
    return cartService.removeItem(req.authUser!.id, itemId);
  });

  app.post("/api/v1/cart/merge", { preHandler: verifyJwt }, async (req, reply) => {
    const body = MergeCartRequestSchema.parse(req.body);
    const cart = await cartService.mergeGuestCart(req.authUser!.id, body);
    return reply.code(200).send(cart);
  });
}
