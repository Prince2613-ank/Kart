import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(4001),
  API_HOST: z.string().default("0.0.0.0"),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  DATABASE_URL: z.string().default("postgresql://kart:kart_dev_pass@localhost:5433/kart_db"),
  VALKEY_URL: z.string().default("redis://localhost:6379"),
  MEILI_URL: z.string().default("http://localhost:7700"),
  MEILI_MASTER_KEY: z.string().default("kart_meili_master_key_dev"),
  S3_ENDPOINT: z.string().default("http://localhost:8333"),
  S3_ACCESS_KEY: z.string().default("kart_s3"),
  S3_SECRET_KEY: z.string().default("kart_s3_pass"),
  S3_BUCKET: z.string().default("kart-media"),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export const env: AppEnv = EnvSchema.parse(process.env);
