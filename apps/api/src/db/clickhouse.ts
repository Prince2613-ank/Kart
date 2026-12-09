import crypto from "node:crypto";
import { createClient } from "@clickhouse/client";
import { env } from "../config/env.js";

export const clickhouse = createClient({
  url: env.CLICKHOUSE_URL,
  username: env.CLICKHOUSE_USER,
  password: env.CLICKHOUSE_PASSWORD,
  database: env.CLICKHOUSE_DB,
  request_timeout: 3000,
});

export type AnalyticsEventType =
  "PRODUCT_VIEWED" | "SEARCH_PERFORMED" | "ORDER_CONFIRMED" | "ORDER_CANCELLED";

export interface AnalyticsEventInput {
  eventType: AnalyticsEventType;
  userId?: string;
  sellerId?: string;
  productId?: string;
  variantId?: string;
  query?: string;
  revenuePaise?: number;
  quantity?: number;
}

let schemaReady = false;

export async function ensureClickHouseSchema(): Promise<void> {
  if (schemaReady) return;
  try {
    await clickhouse.command({
      query: `
        CREATE TABLE IF NOT EXISTS analytics_events (
          event_id String,
          event_type LowCardinality(String),
          user_id String,
          seller_id String,
          product_id String,
          variant_id String,
          query String,
          revenue_paise Int64,
          quantity Int32,
          created_at DateTime64(3) DEFAULT now64(3)
        )
        ENGINE = MergeTree()
        ORDER BY (event_type, created_at)
      `,
    });
    schemaReady = true;
  } catch {
    // Non-fatal in unit test / degraded startup; health probe reports status
  }
}

export async function recordAnalyticsEvent(input: AnalyticsEventInput): Promise<void> {
  try {
    await ensureClickHouseSchema();
    await clickhouse.insert({
      table: "analytics_events",
      values: [
        {
          event_id: crypto.randomUUID(),
          event_type: input.eventType,
          user_id: input.userId ?? "",
          seller_id: input.sellerId ?? "",
          product_id: input.productId ?? "",
          variant_id: input.variantId ?? "",
          query: input.query ?? "",
          revenue_paise: input.revenuePaise ?? 0,
          quantity: input.quantity ?? 0,
        },
      ],
      format: "JSONEachRow",
    });
  } catch {
    // Analytics ingestion must never break user checkout or storefront browsing
  }
}

export interface SellerClickHouseStats {
  totalProductViews: number;
  totalSearchQueries: number;
  confirmedOrdersGmvPaise: number;
  confirmedUnits: number;
  topSearchTerms: Array<{ query: string; hits: number }>;
}

export async function getSellerClickHouseStats(sellerId: string): Promise<SellerClickHouseStats> {
  try {
    await ensureClickHouseSchema();
    const [summaryRes, termsRes] = await Promise.all([
      clickhouse.query({
        query: `
          SELECT
            countIf(event_type = 'PRODUCT_VIEWED' AND seller_id = {sellerId:String}) AS views,
            countIf(event_type = 'SEARCH_PERFORMED') AS searches,
            sumIf(revenue_paise, event_type = 'ORDER_CONFIRMED' AND seller_id = {sellerId:String}) AS gmv,
            sumIf(quantity, event_type = 'ORDER_CONFIRMED' AND seller_id = {sellerId:String}) AS units
          FROM analytics_events
        `,
        query_params: { sellerId },
        format: "JSONEachRow",
      }),
      clickhouse.query({
        query: `
          SELECT query, count() AS hits
          FROM analytics_events
          WHERE event_type = 'SEARCH_PERFORMED' AND query != ''
          GROUP BY query
          ORDER BY hits DESC
          LIMIT 5
        `,
        format: "JSONEachRow",
      }),
    ]);

    const summaryRows = await summaryRes.json<{
      views: string;
      searches: string;
      gmv: string;
      units: string;
    }>();
    const termsRows = await termsRes.json<{ query: string; hits: string }>();

    const row = summaryRows[0];
    return {
      totalProductViews: Number(row?.views ?? 0),
      totalSearchQueries: Number(row?.searches ?? 0),
      confirmedOrdersGmvPaise: Number(row?.gmv ?? 0),
      confirmedUnits: Number(row?.units ?? 0),
      topSearchTerms: termsRows.map((t) => ({ query: t.query, hits: Number(t.hits) })),
    };
  } catch {
    return {
      totalProductViews: 0,
      totalSearchQueries: 0,
      confirmedOrdersGmvPaise: 0,
      confirmedUnits: 0,
      topSearchTerms: [],
    };
  }
}
