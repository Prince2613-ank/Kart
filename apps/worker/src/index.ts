import { KART_QUEUE_NAME, type KartJobPayload } from "@kart/shared";
import { Worker } from "bullmq";
import { Redis } from "ioredis";
import { handleExpireUnpaidOrder } from "./handlers/expireUnpaidOrder.js";
import { handleSendOtpEmail } from "./handlers/sendOtpEmail.js";
import { handleSyncSearchVariant } from "./handlers/syncSearchVariant.js";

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
        await handleSendOtpEmail(payload.email, payload.otp);
        break;
      case "ORDER_CONFIRMED":
        // Phase 6 will generate invoice PDF via Gotenberg & upload to SeaweedFS
        console.info(`[worker] Order confirmed pipeline for order=${payload.orderId}`);
        break;
      case "SYNC_SEARCH_VARIANT":
        await handleSyncSearchVariant(payload.variantId);
        break;
      case "EXPIRE_UNPAID_ORDER":
        await handleExpireUnpaidOrder(payload.orderId);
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
