import { KART_QUEUE_NAME, type KartJobPayload } from "@kart/shared";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { env } from "../config/env.js";

const queueConnection = new Redis(env.VALKEY_URL, {
  maxRetriesPerRequest: null,
  lazyConnect: true,
});

export const kartQueue = new Queue<KartJobPayload>(KART_QUEUE_NAME, {
  connection: queueConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 2000,
    },
    removeOnComplete: 200,
    removeOnFail: 500,
  },
});

export async function closeQueue() {
  await kartQueue.close();
  await queueConnection.quit();
}
