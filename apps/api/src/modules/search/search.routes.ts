import { SearchQuerySchema } from "@kart/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { searchService } from "./search.service.js";

const SuggestQuerySchema = z.object({
  q: z.string().trim().max(80).default(""),
});

export async function searchRoutes(app: FastifyInstance) {
  app.get("/api/v1/search", async (req, reply) => {
    const query = SearchQuerySchema.parse(req.query);
    const { data, cacheHit } = await searchService.search(query);
    reply.header("X-Cache", cacheHit ? "HIT" : "MISS");
    return reply.code(200).send(data);
  });

  app.get("/api/v1/search/suggest", async (req, reply) => {
    const { q } = SuggestQuerySchema.parse(req.query);
    const { data, cacheHit } = await searchService.suggest(q);
    reply.header("X-Cache", cacheHit ? "HIT" : "MISS");
    return reply.code(200).send(data);
  });
}
