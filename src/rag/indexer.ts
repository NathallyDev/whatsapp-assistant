import { createHash } from "node:crypto";
import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Logger } from "pino";
import type { LlmProvider } from "../llm/types.js";
import { chunkMarkdown, embeddingText, type Chunk } from "./chunker.js";
import { VectorStore } from "./vector-store.js";

export interface KnowledgeDocument {
  name: string;
  content: string;
}

export interface IndexSettings {
  knowledgeDir: string;
  indexPath: string;
  embeddingModel: string;
  dimensions: number;
}

export async function readKnowledge(dir: string): Promise<KnowledgeDocument[]> {
  const names = (await readdir(dir)).filter((name) => name.endsWith(".md")).sort();
  if (names.length === 0) {
    throw new Error(`No .md files found in ${dir}`);
  }
  return Promise.all(names.map(async (name) => ({ name, content: await readFile(join(dir, name), "utf8") })));
}

/** Changes whenever a document, the embedding model or the vector size changes. */
export function knowledgeHash(documents: KnowledgeDocument[], embeddingModel: string, dimensions: number): string {
  const hash = createHash("sha256").update(`${embeddingModel}:${dimensions}`);
  for (const document of documents) {
    hash.update(`\n--- ${document.name}\n`).update(document.content);
  }
  return hash.digest("hex");
}

export async function buildIndex(
  provider: LlmProvider,
  documents: KnowledgeDocument[],
  settings: Pick<IndexSettings, "embeddingModel" | "dimensions">,
): Promise<VectorStore> {
  const chunks: Chunk[] = documents.flatMap((document) => chunkMarkdown(document.name, document.content));
  const embeddings = await provider.embed(chunks.map(embeddingText), "document");

  return new VectorStore({
    version: 1,
    embeddingModel: settings.embeddingModel,
    dimensions: settings.dimensions,
    knowledgeHash: knowledgeHash(documents, settings.embeddingModel, settings.dimensions),
    createdAt: new Date().toISOString(),
    entries: chunks.map((chunk, i) => ({ ...chunk, embedding: embeddings[i]! })),
  });
}

/**
 * Loads the saved index, rebuilding it first if the knowledge base changed since it was built.
 * Editing a file in knowledge/ and restarting is all it takes to update the bot.
 */
export async function ensureIndex(provider: LlmProvider, settings: IndexSettings, logger: Logger): Promise<VectorStore> {
  const documents = await readKnowledge(settings.knowledgeDir);
  const expectedHash = knowledgeHash(documents, settings.embeddingModel, settings.dimensions);

  if (await exists(settings.indexPath)) {
    try {
      const store = await VectorStore.load(settings.indexPath);
      if (store.metadata.knowledgeHash === expectedHash) {
        logger.info({ chunks: store.size }, "Knowledge index is up to date");
        return store;
      }
      logger.info("Knowledge base changed, rebuilding the index");
    } catch (error) {
      logger.warn({ err: error }, "Could not read the saved index, rebuilding it");
    }
  }

  const store = await buildIndex(provider, documents, settings);
  await store.save(settings.indexPath);
  logger.info({ chunks: store.size, documents: documents.length }, "Knowledge index built");
  return store;
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}
