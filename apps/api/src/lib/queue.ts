import { KART_QUEUE_NAME, type KartJobPayload } from "@kart/shared";
import { context, propagation } from "@opentelemetry/api";
import { type JobsOptions, Queue } from "bullmq";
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

// Automatically attach active W3C traceparent to background jobs so @kart/worker spans link in Jaeger.
const originalAdd = kartQueue.add.bind(kartQueue);
kartQueue.add = ((name: string, data: KartJobPayload, opts?: JobsOptions) => {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  const tracedData = carrier.traceparent ? { ...data, _traceparent: carrier.traceparent } : data;
  return originalAdd(name as never, tracedData, opts);
}) as typeof kartQueue.add;

export async function closeQueue() {
  await kartQueue.close();
  await queueConnection.quit();
}
