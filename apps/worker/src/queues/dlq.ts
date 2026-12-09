import { KART_QUEUE_NAME } from "@kart/shared";
import { type Job, Queue } from "bullmq";
import type { Redis } from "ioredis";

export const KART_DLQ_NAME = `${KART_QUEUE_NAME}-dlq`;

export function createDlq(connection: Redis) {
  return new Queue(KART_DLQ_NAME, { connection });
}

export async function pushToDlq(dlq: Queue, job: Job, err: Error): Promise<void> {
  await dlq.add("dead-letter", {
    originalQueue: KART_QUEUE_NAME,
    originalJobId: job.id,
    jobName: job.name,
    payload: job.data,
    attemptsMade: job.attemptsMade,
    failedReason: err.message,
    failedAt: new Date().toISOString(),
  });
  console.error(
    `[worker][DLQ] Moved job ${job.id ?? "unknown"} (${job.name}) to ${KART_DLQ_NAME}: ${err.message}`
  );
}
