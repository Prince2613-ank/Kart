import crypto from "node:crypto";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import Fastify from "fastify";
import { globalErrorHandler } from "./common/middleware/errorHandler.js";
import {
  createApiLogStream,
  registerObservabilityMetrics,
} from "./common/observability/metrics.js";
import { registerTracingHooks } from "./common/observability/tracing.js";
import { env } from "./config/env.js";
import { closeAllClients } from "./lib/clients.js";
import { closeQueue } from "./lib/queue.js";
import { addressesRoutes } from "./modules/addresses/addresses.routes.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { cartRoutes } from "./modules/cart/cart.routes.js";
import { catalogRoutes } from "./modules/catalog/catalog.routes.js";
import { checkoutRoutes } from "./modules/checkout/checkout.routes.js";
import { commerceRoutes } from "./modules/commerce/commerce.routes.js";
import { healthRoutes } from "./modules/health/health.routes.js";
import { ordersRoutes } from "./modules/orders/orders.routes.js";
import { pagesRoutes } from "./modules/pages/pages.routes.js";
import { paymentsRoutes } from "./modules/payments/payments.routes.js";
import { searchRoutes } from "./modules/search/search.routes.js";
import { sellerRoutes } from "./modules/seller/seller.routes.js";

export async function buildServer() {
  const logStream = createApiLogStream();
  const app = Fastify({
    logger:
      env.NODE_ENV === "test"
        ? false
        : {
            level: env.NODE_ENV === "production" ? "info" : "debug",
            ...(logStream ? { stream: logStream } : {}),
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

  await app.register(cookie, {
    secret: env.COOKIE_SECRET,
  });

  app.setErrorHandler(globalErrorHandler);

  await registerObservabilityMetrics(app);
  registerTracingHooks(app);

  app.addHook("onSend", async (req, reply) => {
    reply.header("x-request-id", req.id);
    if (process.env.HOSTNAME) {
      reply.header("x-served-by", process.env.HOSTNAME);
    }
  });

  // Feature-Group Module Routes
  await app.register(healthRoutes);
  await app.register(authRoutes);
  await app.register(pagesRoutes);
  await app.register(searchRoutes);
  await app.register(catalogRoutes);
  await app.register(cartRoutes);
  await app.register(addressesRoutes);
  await app.register(checkoutRoutes);
  await app.register(paymentsRoutes);
  await app.register(ordersRoutes);
  await app.register(sellerRoutes);
  await app.register(commerceRoutes);

  app.addHook("onClose", async () => {
    await Promise.allSettled([closeQueue(), closeAllClients()]);
  });

  return app;
}
