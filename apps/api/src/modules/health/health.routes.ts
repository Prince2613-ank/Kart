import type { HealthResponse } from "@kart/shared";
import type { FastifyInstance } from "fastify";
import { checkAllDependencies } from "../../lib/clients.js";

export async function healthRoutes(app: FastifyInstance) {
  app.get("/health", async (req, reply) => {
    const dependencies = await checkAllDependencies();
    const allUp = Object.values(dependencies).every((d) => d.status === "up");

    const body: HealthResponse = {
      status: allUp ? "ok" : "degraded",
      service: "@kart/api",
      timestamp: new Date().toISOString(),
      requestId: req.id,
      dependencies,
    };

    return reply.code(allUp ? 200 : 503).send(body);
  });

  app.get("/api/v1/meta", async () => ({
    name: "Kart E-Commerce API",
    phase: "Phase 8 — Testing, CI/CD, Observability & k6 Load Testing",
    architecture: "Modular Monolith (Feature-Group Modules)",
    stack: {
      api: "Fastify + TypeScript",
      database: "PostgreSQL",
      cacheAndQueue: "Valkey (Open-Source Redis)",
      search: "Meilisearch",
      objectStorage: "SeaweedFS (S3-Compatible, Apache-2.0)",
      imageProxy: "imgproxy (MIT WebP/AVIF Resizer)",
      emailInbox: "Mailpit",
      observability: "Prometheus + Grafana + Loki + Promtail + Jaeger + k6",
    },
  }));
}
