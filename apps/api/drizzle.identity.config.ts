import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema/identity.ts",
  out: "./src/db/migrations/identity",
  dialect: "postgresql",
  dbCredentials: {
    url:
      process.env.IDENTITY_DATABASE_URL ??
      "postgresql://kart:kart_dev_pass@localhost:5433/kart_identity_db",
  },
});
