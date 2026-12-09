import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema/orders.ts",
  out: "./src/db/migrations/orders",
  dialect: "postgresql",
  dbCredentials: {
    url:
      process.env.ORDERS_DATABASE_URL ??
      "postgresql://kart:kart_dev_pass@localhost:5433/kart_orders_db",
  },
});
