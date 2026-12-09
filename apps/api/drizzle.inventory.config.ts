import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema/inventory.ts",
  out: "./src/db/migrations/inventory",
  dialect: "postgresql",
  dbCredentials: {
    url:
      process.env.INVENTORY_DATABASE_URL ??
      "postgresql://kart:kart_dev_pass@localhost:5433/kart_inventory_db",
  },
});
