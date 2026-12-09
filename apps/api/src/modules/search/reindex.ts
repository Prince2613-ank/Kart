import { closeAllClients } from "../../lib/clients.js";
import { searchIndexer } from "./search.indexer.js";

async function main() {
  console.info("[search:reindex] Re-indexing variants into Meilisearch...");
  const { count } = await searchIndexer.reindexAll();
  console.info(`[search:reindex] Indexed ${count} active variants successfully.`);
  await closeAllClients();
}

main().catch(async (err) => {
  console.error("[search:reindex] Failed:", err);
  await closeAllClients();
  process.exit(1);
});
