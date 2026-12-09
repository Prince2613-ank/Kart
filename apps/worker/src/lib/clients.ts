import { createClient } from "@clickhouse/client";
import { Redis } from "ioredis";
import { MeiliSearch } from "meilisearch";
import { MongoClient, type Db } from "mongodb";
import neo4j from "neo4j-driver";
import { Pool } from "pg";

export const identityPool = new Pool({
  connectionString:
    process.env.IDENTITY_DATABASE_URL ??
    "postgresql://kart:kart_dev_pass@localhost:5433/kart_identity_db",
});

export const inventoryPool = new Pool({
  connectionString:
    process.env.INVENTORY_DATABASE_URL ??
    "postgresql://kart:kart_dev_pass@localhost:5433/kart_inventory_db",
});

export const ordersPool = new Pool({
  connectionString:
    process.env.ORDERS_DATABASE_URL ??
    "postgresql://kart:kart_dev_pass@localhost:5433/kart_orders_db",
});

const mongoClient = new MongoClient(
  process.env.MONGODB_URI ??
    "mongodb://kart:kart_mongo_pass@localhost:27017/kart_catalog?authSource=admin",
  { serverSelectionTimeoutMS: 3000, maxPoolSize: 10 }
);

let mongoDb: Db | null = null;
let mongoConnecting: Promise<Db> | null = null;

export async function getMongoCatalogDb(): Promise<Db> {
  if (mongoDb) return mongoDb;
  if (mongoConnecting) return mongoConnecting;

  mongoConnecting = (async () => {
    await mongoClient.connect();
    mongoDb = mongoClient.db("kart_catalog");
    return mongoDb;
  })();

  try {
    return await mongoConnecting;
  } finally {
    mongoConnecting = null;
  }
}

export const clickhouse = createClient({
  url: process.env.CLICKHOUSE_URL ?? "http://localhost:8123",
  username: process.env.CLICKHOUSE_USER ?? "kart",
  password: process.env.CLICKHOUSE_PASSWORD ?? "kart_ch_pass",
  database: process.env.CLICKHOUSE_DB ?? "kart_analytics",
  request_timeout: 3000,
});

export const neo4jDriver = neo4j.driver(
  process.env.NEO4J_URI ?? "bolt://localhost:7687",
  neo4j.auth.basic(
    process.env.NEO4J_USER ?? "neo4j",
    process.env.NEO4J_PASSWORD ?? "kart_neo4j_pass"
  ),
  { maxConnectionPoolSize: 10, connectionTimeout: 3000 }
);

export const meili = new MeiliSearch({
  host: process.env.MEILI_URL ?? "http://localhost:7700",
  apiKey: process.env.MEILI_MASTER_KEY ?? "kart_meili_master_key_dev",
});

export const valkey = new Redis(process.env.VALKEY_URL ?? "redis://localhost:6379", {
  lazyConnect: true,
});

export async function closeWorkerClients(): Promise<void> {
  await Promise.allSettled([
    identityPool.end(),
    inventoryPool.end(),
    ordersPool.end(),
    mongoClient.close(),
    clickhouse.close(),
    neo4jDriver.close(),
    valkey.status === "ready" ? valkey.quit() : Promise.resolve(),
  ]);
}
