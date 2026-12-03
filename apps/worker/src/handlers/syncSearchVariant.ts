import { Redis } from "ioredis";
import { MeiliSearch } from "meilisearch";
import { Pool } from "pg";

const pgPool = new Pool({
  connectionString:
    process.env.DATABASE_URL ?? "postgresql://kart:kart_dev_pass@localhost:5433/kart_db",
});

const meili = new MeiliSearch({
  host: process.env.MEILI_URL ?? "http://localhost:7700",
  apiKey: process.env.MEILI_MASTER_KEY ?? "kart_meili_master_key_dev",
});

const valkey = new Redis(process.env.VALKEY_URL ?? "redis://localhost:6379", {
  lazyConnect: true,
});

export async function handleSyncSearchVariant(variantId: string) {
  const res = await pgPool.query<{
    variantId: string;
    productId: string;
    sku: string;
    title: string;
    slug: string;
    brand: string;
    categorySlug: string;
    categoryName: string;
    description: string;
    attributes: Record<string, string>;
    mrpPaise: number;
    sellingPricePaise: number;
    images: string[];
    ratingAvg: string;
    ratingCount: number;
    isAssured: boolean;
    availableQty: number | null;
    isActive: boolean;
    createdAt: Date;
  }>(
    `SELECT
       pv.id AS "variantId", p.id AS "productId", pv.sku, pv.title, pv.slug,
       p.brand, c.slug AS "categorySlug", c.name AS "categoryName",
       p.description, pv.attributes, pv.mrp_paise AS "mrpPaise",
       pv.selling_price_paise AS "sellingPricePaise", pv.images,
       p.rating_avg AS "ratingAvg", p.rating_count AS "ratingCount",
       p.is_assured AS "isAssured", inv.available_qty AS "availableQty",
       pv.is_active AS "isActive", pv.created_at AS "createdAt"
     FROM product_variants pv
     JOIN products p ON pv.product_id = p.id
     JOIN categories c ON p.category_id = c.id
     LEFT JOIN inventory inv ON inv.variant_id = pv.id
     WHERE pv.id = $1`,
    [variantId]
  );

  const row = res.rows[0];
  const index = meili.index("kart_variants");

  if (!row || !row.isActive) {
    const task = await index.deleteDocument(variantId);
    await meili.tasks.waitForTask(task.taskUid);
  } else {
    const discountPercent =
      row.mrpPaise > 0
        ? Math.max(0, Math.round(((row.mrpPaise - row.sellingPricePaise) / row.mrpPaise) * 100))
        : 0;
    const task = await index.addDocuments(
      [
        {
          variantId: row.variantId,
          productId: row.productId,
          sku: row.sku,
          title: row.title,
          slug: row.slug,
          brand: row.brand,
          categorySlug: row.categorySlug,
          categoryName: row.categoryName,
          description: row.description,
          attributesText: Object.entries(row.attributes ?? {})
            .map(([k, v]) => `${k} ${v}`)
            .join(" "),
          mrpPaise: row.mrpPaise,
          sellingPricePaise: row.sellingPricePaise,
          discountPercent,
          imageUrl: row.images?.[0] ?? "https://placehold.co/400x400/png?text=Kart",
          ratingAvg: row.ratingAvg,
          ratingNumber: Number(row.ratingAvg),
          ratingCount: row.ratingCount,
          isAssured: row.isAssured,
          inStock: (row.availableQty ?? 0) > 0,
          createdAtTs: Math.floor(new Date(row.createdAt).getTime() / 1000),
        },
      ],
      { primaryKey: "variantId" }
    );
    await meili.tasks.waitForTask(task.taskUid);
  }

  if (valkey.status === "wait") await valkey.connect();
  await valkey.incr("search:cache_version");
  await valkey.del("page:home");
  console.info(`[worker] Synced variant=${variantId} to Meilisearch & bumped search cache`);
}
