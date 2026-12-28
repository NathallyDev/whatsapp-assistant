import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import type { Chunk } from "./chunker.js";
import { dot } from "./vector-math.js";

const indexSchema = z.object({
  version: z.literal(1),
  embeddingModel: z.string(),
  dimensions: z.number().int().positive(),
  knowledgeHash: z.string(),
  createdAt: z.string(),
  entries: z.array(
    z.object({
      id: z.string(),
      source: z.string(),
      heading: z.string(),
      text: z.string(),
      embedding: z.array(z.number()),
    }),
  ),
});

export type VectorIndex = z.infer<typeof indexSchema>;
export type IndexEntry = VectorIndex["entries"][number];

export interface SearchResult {
  chunk: Chunk;
  score: number;
}

/**
 * A tiny in-memory vector store persisted as JSON. A portfolio has a few dozen chunks,
 * so a brute-force scan is instant and needs no database.
 */
export class VectorStore {
  constructor(private readonly index: VectorIndex) {}

  get size(): number {
    return this.index.entries.length;
  }

  get metadata(): Omit<VectorIndex, "entries"> {
    const { entries: _entries, ...metadata } = this.index;
    return metadata;
  }

  /** Embeddings are unit vectors, so the dot product is the cosine similarity. */
  search(query: readonly number[], topK: number, minScore = -1): SearchResult[] {
    return this.index.entries
      .map((entry) => ({
        chunk: { id: entry.id, source: entry.source, heading: entry.heading, text: entry.text },
        score: dot(query, entry.embedding),
      }))
      .filter((result) => result.score >= minScore)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  static async load(path: string): Promise<VectorStore> {
    const raw = JSON.parse(await readFile(path, "utf8"));
    return new VectorStore(indexSchema.parse(raw));
  }

  async save(path: string): Promise<void> {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(this.index), "utf8");
  }
}
