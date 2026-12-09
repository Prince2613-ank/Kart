import {
  CreateBucketCommand,
  HeadBucketCommand,
  ListBucketsCommand,
  PutBucketCorsCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { DependencyStatus } from "@kart/shared";
import { Redis } from "ioredis";
import { MeiliSearch } from "meilisearch";
import { Pool } from "pg";
import { env } from "../config/env.js";
import { clickhouse } from "../db/clickhouse.js";
import { mongoClient } from "../db/mongo.js";
import { neo4jDriver } from "../db/neo4j.js";

export const identityPool = new Pool({
  connectionString: env.IDENTITY_DATABASE_URL,
  max: 15,
  connectionTimeoutMillis: 2000,
});

export const inventoryPool = new Pool({
  connectionString: env.INVENTORY_DATABASE_URL,
  max: 20,
  connectionTimeoutMillis: 2000,
});

export const ordersPool = new Pool({
  connectionString: env.ORDERS_DATABASE_URL,
  max: 20,
  connectionTimeoutMillis: 2000,
});

export const valkey = new Redis(env.VALKEY_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  connectTimeout: 2000,
});

export const meili = new MeiliSearch({
  host: env.MEILI_URL,
  apiKey: env.MEILI_MASTER_KEY,
});

export const s3Client = new S3Client({
  endpoint: env.S3_ENDPOINT,
  region: "us-east-1",
  forcePathStyle: true,
  // Required so AWS SDK v3 doesn't attach CRC32 checksums that SeaweedFS rejects on presigned browser PUTs.
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
  credentials: {
    accessKeyId: env.S3_ACCESS_KEY,
    secretAccessKey: env.S3_SECRET_KEY,
  },
});

let mediaBucketConfigured = false;

/**
 * Ensures the media bucket exists and accepts direct browser presigned PUT uploads via CORS.
 */
export async function ensureMediaBucketReady(): Promise<void> {
  if (mediaBucketConfigured) return;

  try {
    await s3Client.send(new HeadBucketCommand({ Bucket: env.S3_BUCKET }));
  } catch {
    try {
      await s3Client.send(new CreateBucketCommand({ Bucket: env.S3_BUCKET }));
    } catch {
      // Bucket may already exist from a concurrent call
    }
  }

  await s3Client.send(
    new PutBucketCorsCommand({
      Bucket: env.S3_BUCKET,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: [env.CORS_ORIGIN, "http://127.0.0.1:3000"],
            AllowedMethods: ["GET", "PUT", "HEAD"],
            AllowedHeaders: ["*"],
            ExposeHeaders: ["ETag"],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    })
  );

  mediaBucketConfigured = true;
}

async function measureProbe(fn: () => Promise<void>): Promise<DependencyStatus> {
  const start = performance.now();
  try {
    await fn();
    return { status: "up", latencyMs: Math.round(performance.now() - start) };
  } catch (err) {
    return {
      status: "down",
      latencyMs: Math.round(performance.now() - start),
      error: err instanceof Error ? err.message : "Unknown error",
    };
  }
}

export async function checkAllDependencies() {
  const [postgres, valkeyStatus, meilisearch, s3, mongodb, clickhouseStatus, neo4jStatus] =
    await Promise.all([
      measureProbe(async () => {
        await Promise.all([
          identityPool.query("SELECT 1"),
          inventoryPool.query("SELECT 1"),
          ordersPool.query("SELECT 1"),
        ]);
      }),
      measureProbe(async () => {
        if (valkey.status === "wait") {
          await valkey.connect();
        }
        await valkey.ping();
      }),
      measureProbe(async () => {
        await meili.health();
      }),
      measureProbe(async () => {
        await s3Client.send(new ListBucketsCommand({}));
      }),
      measureProbe(async () => {
        await mongoClient.db("admin").command({ ping: 1 });
      }),
      measureProbe(async () => {
        await clickhouse.ping();
      }),
      measureProbe(async () => {
        await neo4jDriver.verifyConnectivity();
      }),
    ]);

  return {
    postgres,
    valkey: valkeyStatus,
    meilisearch,
    s3,
    mongodb,
    clickhouse: clickhouseStatus,
    neo4j: neo4jStatus,
  };
}

export async function closeAllClients() {
  await Promise.allSettled([
    identityPool.end(),
    inventoryPool.end(),
    ordersPool.end(),
    valkey.quit(),
    mongoClient.close(),
    clickhouse.close(),
    neo4jDriver.close(),
  ]);
}
