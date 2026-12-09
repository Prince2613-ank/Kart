import { meili, valkey } from "../../lib/clients.js";
import { searchRepository, type SearchDocument } from "./search.repository.js";

export const SEARCH_INDEX_NAME = "kart_variants";
export const SEARCH_CACHE_VERSION_KEY = "search:cache_version";

export async function ensureSearchIndexSettings() {
  try {
    await meili.createIndex(SEARCH_INDEX_NAME, { primaryKey: "variantId" });
  } catch {
    // Index may already exist
  }

  const index = meili.index<SearchDocument>(SEARCH_INDEX_NAME);
  const task = await index.updateSettings({
    searchableAttributes: [
      "title",
      "brand",
      "categoryName",
      "categorySlug",
      "attributesText",
      "description",
    ],
    filterableAttributes: [
      "brand",
      "categorySlug",
      "sellingPricePaise",
      "discountPercent",
      "ratingNumber",
      "isAssured",
      "inStock",
    ],
    sortableAttributes: ["sellingPricePaise", "ratingCount", "createdAtTs", "inStock"],
    rankingRules: ["words", "typo", "proximity", "attribute", "sort", "exactness"],
  });
  await meili.tasks.waitForTask(task.taskUid);
  return index;
}

export async function bumpSearchCacheVersion() {
  if (valkey.status === "wait") await valkey.connect();
  await valkey.incr(SEARCH_CACHE_VERSION_KEY);
}

export const searchIndexer = {
  async reindexAll(): Promise<{ count: number }> {
    const index = await ensureSearchIndexSettings();
    const docs = await searchRepository.findAllActiveForIndexing();

    const clearTask = await index.deleteAllDocuments();
    await meili.tasks.waitForTask(clearTask.taskUid);

    if (docs.length > 0) {
      const addTask = await index.addDocuments(docs, { primaryKey: "variantId" });
      await meili.tasks.waitForTask(addTask.taskUid);
    }

    await bumpSearchCacheVersion();
    return { count: docs.length };
  },

  async syncVariant(variantId: string): Promise<void> {
    const index = meili.index<SearchDocument>(SEARCH_INDEX_NAME);
    const doc = await searchRepository.findVariantForIndexing(variantId);
    if (!doc) {
      const delTask = await index.deleteDocument(variantId);
      await meili.tasks.waitForTask(delTask.taskUid);
    } else {
      const addTask = await index.addDocuments([doc], { primaryKey: "variantId" });
      await meili.tasks.waitForTask(addTask.taskUid);
    }
    await bumpSearchCacheVersion();
  },
};
