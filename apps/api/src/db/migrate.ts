import path from "node:path";
import { pathToFileURL } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { pgPool } from "../lib/clients.js";
import { db } from "./client.js";

const migrationsFolder = path.resolve(import.meta.dirname, "migrations");

/**
 * Applies all pending versioned Drizzle SQL migrations to PostgreSQL.
 * Runs automatically on API startup and via `npm run db:migrate`.
 */
export async function runDatabaseMigrations(): Promise<void> {
  await migrate(db, { migrationsFolder });
}

const isCliEntry =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCliEntry) {
  console.info("[db:migrate] Applying migrations from", migrationsFolder);
  runDatabaseMigrations()
    .then(async () => {
      console.info("[db:migrate] All migrations applied successfully.");
      await pgPool.end();
    })
    .catch(async (err) => {
      console.error("[db:migrate] Migration failed:", err);
      await pgPool.end();
      process.exit(1);
    });
}
