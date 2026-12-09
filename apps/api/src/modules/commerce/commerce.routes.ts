import {
  ToggleWishlistRequestSchema,
  UpdateProfileRequestSchema,
  ValidateCouponRequestSchema,
} from "@kart/shared";
import type { FastifyInstance } from "fastify";
import { verifyJwt } from "../../common/middleware/authGuard.js";
import { commerceService } from "./commerce.service.js";

export async function commerceRoutes(app: FastifyInstance) {
  app.get("/api/v1/coupons", async () => {
    const list = await commerceService.listActiveCoupons();
    return { coupons: list };
  });

  app.post("/api/v1/coupons/validate", async (req) => {
    const body = ValidateCouponRequestSchema.parse(req.body);
    return commerceService.validateCoupon(body.code, body.subtotalPaise);
  });

  app.get("/api/v1/wishlist", { preHandler: verifyJwt }, async (req) => {
    return commerceService.listWishlist(req.authUser!.id);
  });

  app.post("/api/v1/wishlist/toggle", { preHandler: verifyJwt }, async (req) => {
    const body = ToggleWishlistRequestSchema.parse(req.body);
    return commerceService.toggleWishlist(req.authUser!.id, body.variantId);
  });

  app.patch("/api/v1/auth/me", { preHandler: verifyJwt }, async (req) => {
    const body = UpdateProfileRequestSchema.parse(req.body);
    const user = await commerceService.updateProfile(req.authUser!.id, body);
    return { user };
  });
}
