import crypto from "node:crypto";
import cors from "@fastify/cors";
import Fastify from "fastify";
import { globalErrorHandler } from "./common/middleware/errorHandler.js";
import { env } from "./config/env.js";
import { closeAllClients } from "./lib/clients.js";
import { healthRoutes } from "./modules/health/health.routes.js";

export async function buildServer() {
  const app = Fastify({
    logger: {
      level: env.NODE_ENV === "production" ? "info" : "debug",
    },
    genReqId: (req) => {
      const incoming = req.headers["x-request-id"];
      return typeof incoming === "string" && incoming.length > 0 ? incoming : crypto.randomUUID();
    },
  });

  await app.register(cors, {
    origin: env.CORS_ORIGIN,
    credentials: true,
  });

  app.setErrorHandler(globalErrorHandler);

  app.addHook("onSend", async (req, reply) => {
    reply.header("x-request-id", req.id);
  });

  // Feature-Group Module Routes
  await app.register(healthRoutes);

  app.addHook("onClose", async () => {
    await closeAllClients();
  });

  return app;
}
