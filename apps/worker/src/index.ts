import { KART_QUEUE_NAME, type KartJobPayload } from "@kart/shared";
import { Worker } from "bullmq";
import { Redis } from "ioredis";

const valkeyUrl = process.env.VALKEY_URL ?? "redis://localhost:6379";

const connection = new Redis(valkeyUrl, {
  maxRetriesPerRequest: null,
});

const worker = new Worker<KartJobPayload>(
  KART_QUEUE_NAME,
  async (job) => {
    const payload = job.data;
    console.info(`[worker] Processing job ${job.id} (${payload.type})`);

    switch (payload.type) {
      case "SEND_OTP_EMAIL":
        // Phase 1 will send via Nodemailer -> Mailpit (localhost:1025)
        console.info(`[worker] OTP queued for ${payload.email}`);
        break;
      case "ORDER_CONFIRMED":
        // Phase 6 will generate invoice PDF via Gotenberg & upload to MinIO
        console.info(`[worker] Order confirmed pipeline for order=${payload.orderId}`);
        break;
      case "SYNC_SEARCH_VARIANT":
        // Phase 3/7 will sync updated stock/price to Meilisearch
        console.info(`[worker] Search sync for variant=${payload.variantId}`);
        break;
    }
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
});

async function shutdown(signal: string) {
  console.info(`[worker] Received ${signal}, shutting down...`);
  await worker.close();
  await connection.quit();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
