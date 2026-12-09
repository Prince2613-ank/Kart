import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(4001),
  API_HOST: z.string().default("0.0.0.0"),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  DATABASE_URL: z.string().default("postgresql://kart:kart_dev_pass@localhost:5433/kart_db"),
  IDENTITY_DATABASE_URL: z
    .string()
    .default("postgresql://kart:kart_dev_pass@localhost:5433/kart_identity_db"),
  INVENTORY_DATABASE_URL: z
    .string()
    .default("postgresql://kart:kart_dev_pass@localhost:5433/kart_inventory_db"),
  ORDERS_DATABASE_URL: z
    .string()
    .default("postgresql://kart:kart_dev_pass@localhost:5433/kart_orders_db"),
  MONGODB_URI: z
    .string()
    .default("mongodb://kart:kart_mongo_pass@localhost:27017/kart_catalog?authSource=admin"),
  CLICKHOUSE_URL: z.string().default("http://localhost:8123"),
  CLICKHOUSE_USER: z.string().default("kart"),
  CLICKHOUSE_PASSWORD: z.string().default("kart_ch_pass"),
  CLICKHOUSE_DB: z.string().default("kart_analytics"),
  NEO4J_URI: z.string().default("bolt://localhost:7687"),
  NEO4J_USER: z.string().default("neo4j"),
  NEO4J_PASSWORD: z.string().default("kart_neo4j_pass"),
  VALKEY_URL: z.string().default("redis://localhost:6379"),
  MEILI_URL: z.string().default("http://localhost:7700"),
  MEILI_MASTER_KEY: z.string().default("kart_meili_master_key_dev"),
  S3_ENDPOINT: z.string().default("http://localhost:8333"),
  S3_ACCESS_KEY: z.string().default("kart_s3"),
  S3_SECRET_KEY: z.string().default("kart_s3_pass"),
  S3_BUCKET: z.string().default("kart-media"),
  GOTENBERG_URL: z.string().default("http://localhost:3005"),
  IMGPROXY_URL: z.string().default("http://localhost:8080"),
  OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: z.string().default("http://localhost:4318/v1/traces"),
  JWT_ACCESS_SECRET: z.string().min(16).default("kart_dev_access_secret_change_in_prod_32chars"),
  JWT_REFRESH_SECRET: z.string().min(16).default("kart_dev_refresh_secret_change_in_prod_32chars"),
  GATEWAY_HMAC_SECRET: z.string().min(16).default("kart_dev_gateway_hmac_secret_32chars"),
  AUTH_RP_ID: z.string().default("localhost"),
  AUTH_ORIGINS: z.string().default("http://localhost:3000,http://localhost:8088"),
  COOKIE_SECRET: z.string().min(16).default("kart_dev_cookie_secret_change_in_prod_32chars"),
  PAYMENT_WEBHOOK_SECRET: z
    .string()
    .min(16)
    .default("kart_dev_webhook_secret_change_in_prod_32chars"),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export const env: AppEnv = EnvSchema.parse(process.env);
