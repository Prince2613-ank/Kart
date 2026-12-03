import type { FastifyInstance } from "fastify";
import { PageSlugParamSchema } from "./pages.schema.js";
import { pagesService } from "./pages.service.js";

export async function pagesRoutes(app: FastifyInstance) {
  app.get("/api/v1/pages/:slug", async (req, reply) => {
    const { slug } = PageSlugParamSchema.parse(req.params);
    const { payload, cacheHit } = await pagesService.getPageBySlug(slug);
    reply.header("X-Cache", cacheHit ? "HIT" : "MISS");
    return reply.code(200).send(payload);
  });
}
