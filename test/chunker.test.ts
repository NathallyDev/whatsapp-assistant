import { describe, expect, it } from "vitest";
import { chunkMarkdown, embeddingText } from "../src/rag/chunker.js";

const doc = `# Experience

Intro paragraph.

## Partnner (2025 to present)

Node.js and Docker back ends.

### Details

Ladder programming.

## Pequi Tech

PHP web systems.
`;

describe("chunkMarkdown", () => {
  it("creates one chunk per section with its heading path", () => {
    const chunks = chunkMarkdown("experience.md", doc);

    expect(chunks.map((c) => c.heading)).toEqual([
      "Experience",
      "Experience > Partnner (2025 to present)",
      "Experience > Partnner (2025 to present) > Details",
      "Experience > Pequi Tech",
    ]);
    expect(chunks[1]!.text).toBe("Node.js and Docker back ends.");
    expect(chunks.map((c) => c.id)).toEqual([
      "experience.md#0",
      "experience.md#1",
      "experience.md#2",
      "experience.md#3",
    ]);
  });

  it("skips sections without content", () => {
    const chunks = chunkMarkdown("a.md", "# Title\n\n## Empty\n\n## Filled\n\ntext");
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.heading).toBe("Title > Filled");
  });

  it("splits long sections on paragraph boundaries", () => {
    const paragraph = "word ".repeat(50).trim();
    const chunks = chunkMarkdown("long.md", `# Long\n\n${paragraph}\n\n${paragraph}\n\n${paragraph}`, {
      maxChars: 600,
    });

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(600);
      expect(chunk.heading).toBe("Long");
    }
  });

  it("prefixes the heading in the embedded text", () => {
    const [chunk] = chunkMarkdown("a.md", "# Skills\n\nJava, Node.js");
    expect(embeddingText(chunk!)).toBe("Skills\n\nJava, Node.js");
  });
});
