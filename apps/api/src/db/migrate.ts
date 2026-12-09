import path from "node:path";
import { pathToFileURL } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { identityPool, inventoryPool, ordersPool } from "../lib/clients.js";
import { ensureClickHouseSchema } from "./clickhouse.js";
import { identityDb, inventoryDb, ordersDb } from "./client.js";
import { ensureMongoIndexes } from "./mongo.js";
import { ensureNeo4jSchema } from "./neo4j.js";

const identityMigrations = path.resolve(import.meta.dirname, "migrations", "identity");
const inventoryMigrations = path.resolve(import.meta.dirname, "migrations", "inventory");
const ordersMigrations = path.resolve(import.meta.dirname, "migrations", "orders");

/**
 * Applies versioned Drizzle SQL migrations across all 3 PostgreSQL databases
 * and initializes MongoDB indexes, ClickHouse MergeTree schema, and Neo4j constraints.
 */
export async function runDatabaseMigrations(): Promise<void> {
  await Promise.all([
    migrate(identityDb, { migrationsFolder: identityMigrations }),
    migrate(inventoryDb, { migrationsFolder: inventoryMigrations }),
    migrate(ordersDb, { migrationsFolder: ordersMigrations }),
    ensureMongoIndexes(),
    ensureClickHouseSchema(),
    ensureNeo4jSchema(),
  ]);
}

const isCliEntry =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCliEntry) {
  console.info(
    "[db:migrate] Applying polyglot migrations (3 PostgreSQL DBs + Mongo + ClickHouse + Neo4j)..."
  );
  runDatabaseMigrations()
    .then(async () => {
      console.info("[db:migrate] All polyglot schemas and migrations applied successfully.");
      await Promise.allSettled([identityPool.end(), inventoryPool.end(), ordersPool.end()]);
      process.exit(0);
    })
    .catch(async (err) => {
      console.error("[db:migrate] Migration failed:", err);
      await Promise.allSettled([identityPool.end(), inventoryPool.end(), ordersPool.end()]);
      process.exit(1);
    });
}
