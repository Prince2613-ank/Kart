import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { pgPool } from "../lib/clients.js";
import { db } from "./client.js";

const migrationsFolder = path.resolve(import.meta.dirname, "migrations");

async function main() {
  console.info("[db:migrate] Applying migrations from", migrationsFolder);
  await migrate(db, { migrationsFolder });
  console.info("[db:migrate] All migrations applied successfully.");
  await pgPool.end();
}

main().catch(async (err) => {
  console.error("[db:migrate] Migration failed:", err);
  await pgPool.end();
  process.exit(1);
});
