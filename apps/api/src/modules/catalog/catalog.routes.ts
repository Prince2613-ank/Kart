import {
  AnswerQuestionRequestSchema,
  CreateQuestionRequestSchema,
  CreateReviewRequestSchema,
  PincodeQuerySchema,
} from "@kart/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireRole, verifyJwt } from "../../common/middleware/authGuard.js";
import { ProductIdParamSchema, SlugParamSchema } from "./catalog.schema.js";
import { catalogService } from "./catalog.service.js";

const ReviewIdParamSchema = z.object({ reviewId: z.string().uuid() });
const QuestionIdParamSchema = z.object({ questionId: z.string().uuid() });
const CompareQuerySchema = z.object({ ids: z.string().default("") });

export async function catalogRoutes(app: FastifyInstance) {
  app.get("/api/v1/products/:slug", async (req, reply) => {
    const { slug } = SlugParamSchema.parse(req.params);
    const { data, cacheHit } = await catalogService.getProductDetail(slug);
    reply.header("X-Cache", cacheHit ? "HIT" : "MISS");
    return reply.code(200).send(data);
  });

  app.get("/api/v1/compare", async (req) => {
    const { ids } = CompareQuerySchema.parse(req.query);
    const parsedIds = ids
      .split(",")
      .map((s) => s.trim())
      .filter((s) => z.string().uuid().safeParse(s).success)
      .slice(0, 4);
    const items = await catalogService.compareVariants(parsedIds);
    return { items };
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

  app.post("/api/v1/reviews/:reviewId/helpful", { preHandler: verifyJwt }, async (req) => {
    const { reviewId } = ReviewIdParamSchema.parse(req.params);
    return catalogService.markReviewHelpful(reviewId, req.authUser!.id);
  });

  app.post(
    "/api/v1/products/:productId/questions",
    { preHandler: verifyJwt },
    async (req, reply) => {
      const { productId } = ProductIdParamSchema.parse(req.params);
      const body = CreateQuestionRequestSchema.parse(req.body);
      const question = await catalogService.askQuestion(productId, req.authUser!.id, body);
      return reply.code(201).send({ question });
    }
  );

  app.post(
    "/api/v1/questions/:questionId/answer",
    { preHandler: [requireRole("SELLER", "ADMIN")] },
    async (req) => {
      const { questionId } = QuestionIdParamSchema.parse(req.params);
      const body = AnswerQuestionRequestSchema.parse(req.body);
      const question = await catalogService.answerQuestion(
        questionId,
        req.authUser!.email.split("@")[0] ?? "Seller Support",
        body.answer
      );
      return { question };
    }
  );
}
