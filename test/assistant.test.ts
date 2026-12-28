import { describe, expect, it } from "vitest";
import { Assistant } from "../src/bot/assistant.js";
import { SYSTEM_PROMPT } from "../src/bot/prompts.js";
import { buildIndex } from "../src/rag/indexer.js";
import { FakeLlm } from "./fakes.js";

async function setup() {
  const llm = new FakeLlm();
  const store = await buildIndex(
    llm,
    [
      { name: "research.md", content: "# Research\n\nAI that detects hotspot defects in solar panels." },
      { name: "experience.md", content: "# Experience\n\nPartnner: Node and Docker back ends." },
    ],
    { embeddingModel: "fake", dimensions: 11 },
  );
  return { llm, assistant: new Assistant(llm, store, { topK: 1, minScore: 0.3 }) };
}

describe("Assistant", () => {
  it("sends the retrieved context with the question", async () => {
    const { llm, assistant } = await setup();
    llm.reply = "She researches solar hotspots.";

    const reply = await assistant.answer("What is her solar research about?");

    expect(reply.text).toBe("She researches solar hotspots.");
    expect(reply.sources[0]!.chunk.source).toBe("research.md");

    const request = llm.requests[0]!;
    expect(request.system).toBe(SYSTEM_PROMPT);
    const lastTurn = request.messages.at(-1)!;
    expect(lastTurn.role).toBe("user");
    expect(lastTurn.text).toContain("AI that detects hotspot defects");
    expect(lastTurn.text).toContain("VISITOR MESSAGE:\nWhat is her solar research about?");
  });

  it("tells the model when nothing relevant was found", async () => {
    const { llm, assistant } = await setup();

    await assistant.answer("What is her favourite pizza?");

    expect(llm.requests[0]!.messages.at(-1)!.text).toContain("no relevant information found");
  });

  it("keeps the history and uses the previous question to search follow-ups", async () => {
    const { llm, assistant } = await setup();
    const history = [
      { role: "user" as const, text: "Where does she work? Partnner?" },
      { role: "assistant" as const, text: "At Partnner." },
    ];

    const reply = await assistant.answer("And what does she do there?", history);

    expect(reply.sources[0]!.chunk.source).toBe("experience.md");
    expect(llm.embedCalls.at(-1)!.task).toBe("query");
    expect(llm.embedCalls.at(-1)!.texts[0]).toContain("Partnner");
    expect(llm.requests[0]!.messages.slice(0, 2)).toEqual(history);
  });
});
