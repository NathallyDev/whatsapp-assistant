import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildIndex, ensureIndex, knowledgeHash } from "../src/rag/indexer.js";
import { cosineSimilarity, normalize } from "../src/rag/vector-math.js";
import { VectorStore } from "../src/rag/vector-store.js";
import { FakeLlm, fakeEmbedding, silentLogger } from "./fakes.js";

const documents = [
  { name: "research.md", content: "# Research\n\nAI that detects hotspot defects in solar panels." },
  { name: "experience.md", content: "# Experience\n\nPartnner: Node and Docker back ends, Ladder." },
  { name: "about.md", content: "# Contact\n\nContact her through the portfolio." },
];
const settings = { embeddingModel: "fake-model", dimensions: 11 };

describe("vector math", () => {
  it("normalizes to unit length", () => {
    const [x, y] = normalize([3, 4]);
    expect(x).toBeCloseTo(0.6);
    expect(y).toBeCloseTo(0.8);
  });

  it("computes cosine similarity", () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
    expect(() => cosineSimilarity([1], [1, 2])).toThrow(/mismatch/);
  });
});

describe("VectorStore", () => {
  it("returns the most similar chunks first", async () => {
    const store = await buildIndex(new FakeLlm(), documents, settings);

    const results = store.search(fakeEmbedding("tell me about the solar hotspot research"), 2);

    expect(results[0]!.chunk.source).toBe("research.md");
    expect(results[0]!.score).toBeGreaterThan(results[1]!.score);
  });

  it("drops results below the minimum score", async () => {
    const store = await buildIndex(new FakeLlm(), documents, settings);
    const results = store.search(fakeEmbedding("solar hotspot"), 3, 0.5);
    expect(results.map((r) => r.chunk.source)).toEqual(["research.md"]);
  });

  it("round-trips through a JSON file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "index-"));
    const path = join(dir, "nested", "index.json");
    const store = await buildIndex(new FakeLlm(), documents, settings);

    await store.save(path);
    const loaded = await VectorStore.load(path);

    expect(loaded.size).toBe(store.size);
    expect(loaded.metadata.knowledgeHash).toBe(knowledgeHash(documents, "fake-model", 11));
  });
});

describe("ensureIndex", () => {
  async function knowledgeDir(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), "knowledge-"));
    for (const document of documents) {
      await writeFile(join(dir, document.name), document.content);
    }
    return dir;
  }

  it("builds once and reuses the saved index while the knowledge is unchanged", async () => {
    const dir = await knowledgeDir();
    const indexPath = join(dir, "index.json");
    const llm = new FakeLlm();
    const options = { knowledgeDir: dir, indexPath, ...settings };

    await ensureIndex(llm, options, silentLogger);
    await ensureIndex(llm, options, silentLogger);
    expect(llm.embedCalls).toHaveLength(1);

    await writeFile(join(dir, "about.md"), "# Contact\n\nNew contact details.");
    const rebuilt = await ensureIndex(llm, options, silentLogger);

    expect(llm.embedCalls).toHaveLength(2);
    expect(await readFile(indexPath, "utf8")).toContain("New contact details.");
    expect(rebuilt.size).toBe(3);
  });

  it("rebuilds when the saved index is corrupt", async () => {
    const dir = await knowledgeDir();
    const indexPath = join(dir, "index.json");
    await writeFile(indexPath, "{not json");

    const store = await ensureIndex(new FakeLlm(), { knowledgeDir: dir, indexPath, ...settings }, silentLogger);
    expect(store.size).toBe(3);
  });
});
