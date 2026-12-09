import { KART_QUEUE_NAME, type KartJobPayload } from "@kart/shared";
import { Worker } from "bullmq";
import { Redis } from "ioredis";
import { handleExpireUnpaidOrder } from "./handlers/expireUnpaidOrder.js";
import { handleOrderConfirmed } from "./handlers/orderConfirmed.js";
import { handleSendOtpEmail } from "./handlers/sendOtpEmail.js";
import { handleSyncSearchVariant } from "./handlers/syncSearchVariant.js";
import { closeWorkerClients } from "./lib/clients.js";
import { createDlq, pushToDlq } from "./queues/dlq.js";
import { runWithJobSpan, shutdownWorkerTracing, startWorkerTracing } from "./telemetry.js";

startWorkerTracing();
const valkeyUrl = process.env.VALKEY_URL ?? "redis://localhost:6379";

const connection = new Redis(valkeyUrl, {
  maxRetriesPerRequest: null,
});

const dlq = createDlq(connection);

const worker = new Worker<KartJobPayload>(
  KART_QUEUE_NAME,
  async (job) => {
    const payload = job.data;
    console.info(`[worker] Processing job ${job.id} (${payload.type})`);

    await runWithJobSpan(job.id, payload.type, payload._traceparent, async () => {
      switch (payload.type) {
        case "SEND_OTP_EMAIL":
          await handleSendOtpEmail(payload.email, payload.otp);
          break;
        case "ORDER_CONFIRMED":
          await handleOrderConfirmed(payload.orderId);
          break;
        case "SYNC_SEARCH_VARIANT":
          await handleSyncSearchVariant(payload.variantId);
          break;
        case "EXPIRE_UNPAID_ORDER":
          await handleExpireUnpaidOrder(payload.orderId);
          break;
      }
    });
  },
  {
    connection,
    concurrency: 5,
  }
);

worker.on("ready", () => {
  console.info(`[worker] Listening on queue "${KART_QUEUE_NAME}" (${valkeyUrl})`);
});

worker.on("failed", (job, err) => {
  console.error(`[worker] Job ${job?.id ?? "unknown"} failed:`, err.message);
  if (job) {
    const maxAttempts = job.opts.attempts ?? 1;
    if (job.attemptsMade >= maxAttempts) {
      void pushToDlq(dlq, job, err);
    }
  }
});

async function shutdown(signal: string) {
  console.info(`[worker] Received ${signal}, shutting down...`);
  await worker.close();
  await dlq.close();
  await connection.quit();
  await closeWorkerClients();
  await shutdownWorkerTracing();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
