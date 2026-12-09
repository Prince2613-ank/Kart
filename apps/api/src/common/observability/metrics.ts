import fs from "node:fs";
import path from "node:path";
import { Writable } from "node:stream";
import type { FastifyInstance } from "fastify";
import fastifyMetrics from "fastify-metrics";
import { env } from "../../config/env.js";
import { kartQueue } from "../../lib/queue.js";

/**
 * Tees Fastify Pino JSON logs to stdout and `logs/api.log` so Promtail/Loki can index `reqId` locally.
 */
export function createApiLogStream(): Writable | undefined {
  if (env.NODE_ENV === "test") return undefined;

  const logsDir = path.resolve(import.meta.dirname, "../../../../../logs");
  fs.mkdirSync(logsDir, { recursive: true });
  const fileStream = fs.createWriteStream(path.join(logsDir, "api.log"), { flags: "a" });

  return new Writable({
    write(chunk, encoding, callback) {
      process.stdout.write(chunk, encoding);
      fileStream.write(chunk, encoding, callback);
    },
  });
}

export async function registerObservabilityMetrics(app: FastifyInstance) {
  await app.register(fastifyMetrics.default ?? fastifyMetrics, {
    endpoint: "/metrics",
    clearRegisterOnInit: true,
    routeMetrics: {
      enabled: true,
      routeBlacklist: ["/metrics"],
    },
  });

  const PromGauge = app.metrics.client.Gauge;
  new PromGauge({
    name: "kart_bullmq_jobs",
    help: "Current number of BullMQ jobs in kart-events by state",
    labelNames: ["queue", "state"] as const,
    async collect() {
      try {
        const counts = await kartQueue.getJobCounts("waiting", "active", "failed", "delayed");
        for (const [state, count] of Object.entries(counts)) {
          this.set({ queue: "kart-events", state }, count);
        }
      } catch {
        // Ignore transient Valkey disconnect during scrape so /metrics still responds
      }
    },
  });
}
