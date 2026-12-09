import { shutdownApiTracing, startApiTracing } from "./common/observability/tracing.js";
import { env } from "./config/env.js";
import { runDatabaseMigrations } from "./db/migrate.js";
import { buildServer } from "./server.js";

startApiTracing();
const app = await buildServer();

async function shutdown(signal: string) {
  app.log.info({ signal }, "Shutting down @kart/api gracefully...");
  await app.close();
  await shutdownApiTracing();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

try {
  await runDatabaseMigrations();
  app.log.info("Database migrations verified/applied automatically");
  await app.listen({ port: env.API_PORT, host: env.API_HOST });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
