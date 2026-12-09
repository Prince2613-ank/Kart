import { CheckoutRequestSchema } from "@kart/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { AppError } from "../../common/errors/AppError.js";
import { verifyJwt } from "../../common/middleware/authGuard.js";
import { checkoutService } from "./checkout.service.js";

const IdempotencyHeaderSchema = z.string().trim().min(8).max(128);

export async function checkoutRoutes(app: FastifyInstance) {
  app.post("/api/v1/checkout", { preHandler: verifyJwt }, async (req, reply) => {
    const rawKey = req.headers["idempotency-key"];
    const parsedKey = IdempotencyHeaderSchema.safeParse(rawKey);
    if (!parsedKey.success) {
      throw AppError.badRequest("Valid 'Idempotency-Key' header (8-128 chars) is required");
    }

    const body = CheckoutRequestSchema.parse(req.body);
    const result = await checkoutService.placeOrder(req.authUser!.id, parsedKey.data, body);
    return reply.code(result.idempotentReplay ? 200 : 201).send(result);
  });
}
