/**
 * Rebuilds data/index.json from the Markdown files in knowledge/.
 * Usage: npm run ingest
 */
import { loadScriptConfig } from "../config.js";
import { loadDotEnv } from "../env.js";
import { GeminiProvider } from "../llm/gemini.js";
import { buildIndex, readKnowledge } from "../rag/indexer.js";

loadDotEnv();
const config = loadScriptConfig();

const llm = new GeminiProvider({
  apiKey: config.GEMINI_API_KEY,
  chatModel: config.GEMINI_CHAT_MODEL,
  embeddingModel: config.GEMINI_EMBEDDING_MODEL,
  embeddingDimensions: config.EMBEDDING_DIMENSIONS,
});

const documents = await readKnowledge(config.KNOWLEDGE_DIR);
console.log(`Embedding ${documents.length} documents from ${config.KNOWLEDGE_DIR}/ ...`);

const store = await buildIndex(llm, documents, {
  embeddingModel: config.GEMINI_EMBEDDING_MODEL,
  dimensions: config.EMBEDDING_DIMENSIONS,
});
await store.save(config.INDEX_PATH);

console.log(`Saved ${store.size} chunks to ${config.INDEX_PATH}`);
