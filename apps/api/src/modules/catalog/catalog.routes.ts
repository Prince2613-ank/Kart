import { CreateReviewRequestSchema, PincodeQuerySchema } from "@kart/shared";
import type { FastifyInstance } from "fastify";
import { verifyJwt } from "../../common/middleware/authGuard.js";
import { ProductIdParamSchema, SlugParamSchema } from "./catalog.schema.js";
import { catalogService } from "./catalog.service.js";

export async function catalogRoutes(app: FastifyInstance) {
  app.get("/api/v1/products/:slug", async (req, reply) => {
    const { slug } = SlugParamSchema.parse(req.params);
    const { data, cacheHit } = await catalogService.getProductDetail(slug);
    reply.header("X-Cache", cacheHit ? "HIT" : "MISS");
    return reply.code(200).send(data);
  });

  app.get("/api/v1/serviceability", async (req, reply) => {
    const { pincode } = PincodeQuerySchema.parse(req.query);
    const { data, cacheHit } = await catalogService.checkServiceability(pincode);
    reply.header("X-Cache", cacheHit ? "HIT" : "MISS");
    return reply.code(200).send(data);
  });

  app.post("/api/v1/products/:productId/reviews", { preHandler: verifyJwt }, async (req, reply) => {
    const { productId } = ProductIdParamSchema.parse(req.params);
    const body = CreateReviewRequestSchema.parse(req.body);
    const review = await catalogService.addReview(productId, req.authUser!.id, body);
    return reply.code(201).send({ review });
  });
}
