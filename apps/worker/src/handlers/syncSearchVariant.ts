import { getMongoCatalogDb, inventoryPool, meili, valkey } from "../lib/clients.js";

export async function handleSyncSearchVariant(variantId: string) {
  const mongoDb = await getMongoCatalogDb();
  const variant = await mongoDb
    .collection<{
      _id: string;
      productId: string;
      sku: string;
      title: string;
      slug: string;
      attributes: Record<string, string>;
      mrpPaise: number;
      sellingPricePaise: number;
      images: string[];
      isActive: boolean;
      createdAt: Date;
    }>("product_variants")
    .findOne({ _id: variantId });

  const index = meili.index("kart_variants");

  if (!variant || !variant.isActive) {
    const task = await index.deleteDocument(variantId);
    await meili.tasks.waitForTask(task.taskUid);
  } else {
    const product = await mongoDb
      .collection<{
        _id: string;
        categoryId: string;
        brand: string;
        description: string;
        ratingAvg: string;
        ratingCount: number;
        isAssured: boolean;
      }>("products")
      .findOne({ _id: variant.productId });

    const category = product
      ? await mongoDb
          .collection<{ _id: string; slug: string; name: string }>("categories")
          .findOne({ _id: product.categoryId })
      : null;

    if (!product || !category) {
      const task = await index.deleteDocument(variantId);
      await meili.tasks.waitForTask(task.taskUid);
    } else {
      const invRes = await inventoryPool.query<{ availableQty: number }>(
        'SELECT available_qty AS "availableQty" FROM inventory WHERE variant_id = $1 LIMIT 1',
        [variantId]
      );
      const availableQty = invRes.rows[0]?.availableQty ?? 0;

      const discountPercent =
        variant.mrpPaise > 0
          ? Math.max(
              0,
              Math.round(((variant.mrpPaise - variant.sellingPricePaise) / variant.mrpPaise) * 100)
            )
          : 0;

      const task = await index.addDocuments(
        [
          {
            variantId: variant._id,
            productId: product._id,
            sku: variant.sku,
            title: variant.title,
            slug: variant.slug,
            brand: product.brand,
            categorySlug: category.slug,
            categoryName: category.name,
            description: product.description,
            attributesText: Object.entries(variant.attributes ?? {})
              .map(([k, v]) => `${k} ${v}`)
              .join(" "),
            mrpPaise: variant.mrpPaise,
            sellingPricePaise: variant.sellingPricePaise,
            discountPercent,
            imageUrl: variant.images?.[0] ?? "https://placehold.co/400x400/png?text=Kart",
            ratingAvg: product.ratingAvg,
            ratingNumber: Number(product.ratingAvg),
            ratingCount: product.ratingCount,
            isAssured: product.isAssured,
            inStock: availableQty > 0,
            createdAtTs: Math.floor(new Date(variant.createdAt).getTime() / 1000),
          },
        ],
        { primaryKey: "variantId" }
      );
      await meili.tasks.waitForTask(task.taskUid);
    }
  }

  if (valkey.status === "wait") await valkey.connect();
  await valkey.incr("search:cache_version");
  await valkey.del("page:home");
  console.info(`[worker] Synced variant=${variantId} to Meilisearch & bumped search cache`);
}
