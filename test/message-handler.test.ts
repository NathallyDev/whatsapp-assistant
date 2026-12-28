import { describe, expect, it } from "vitest";
import { ConversationStore } from "../src/bot/conversation-store.js";
import { MessageHandler, hashUser } from "../src/bot/message-handler.js";
import {
  FALLBACK_MESSAGE,
  RATE_LIMIT_MESSAGE,
  RESET_MESSAGE,
  UNSUPPORTED_MESSAGE,
} from "../src/bot/prompts.js";
import { RateLimiter } from "../src/bot/rate-limiter.js";
import type { IncomingMessage } from "../src/whatsapp/types.js";
import { FakeWhatsApp, silentLogger } from "./fakes.js";

function setup(options: { limit?: number; fail?: boolean } = {}) {
  const whatsapp = new FakeWhatsApp();
  const conversations = new ConversationStore(5, 60_000);
  const questions: string[] = [];
  const handler = new MessageHandler({
    assistant: {
      answer: async (question) => {
        if (options.fail) throw new Error("boom");
        questions.push(question);
        return { text: `answer to: ${question}`, sources: [] };
      },
    },
    whatsapp,
    conversations,
    rateLimiter: new RateLimiter(options.limit ?? 10, 60_000),
    logger: silentLogger,
  });
  return { handler, whatsapp, conversations, questions };
}

let counter = 0;
function message(text?: string, type = "text"): IncomingMessage {
  return { id: `wamid.${++counter}`, from: "5562999990000", type, text };
}

describe("MessageHandler", () => {
  it("answers text messages and remembers the turn", async () => {
    const { handler, whatsapp, conversations } = setup();
    const incoming = message("Where does she work?");

    await handler.handle(incoming);

    expect(whatsapp.read).toEqual([incoming.id]);
    expect(whatsapp.sent).toEqual([{ to: "5562999990000", text: "answer to: Where does she work?" }]);
    expect(conversations.history("5562999990000")).toHaveLength(2);
  });

  it("answers each message id only once", async () => {
    const { handler, whatsapp } = setup();
    const incoming = message("hi");

    await handler.handle(incoming);
    await handler.handle(incoming);

    expect(whatsapp.sent).toHaveLength(1);
  });

  it("explains that only text is supported", async () => {
    const { handler, whatsapp, questions } = setup();

    await handler.handle(message(undefined, "audio"));

    expect(whatsapp.sent[0]!.text).toBe(UNSUPPORTED_MESSAGE);
    expect(questions).toEqual([]);
  });

  it("resets the conversation on command", async () => {
    const { handler, whatsapp, conversations } = setup();
    await handler.handle(message("hello"));

    await handler.handle(message("  Reiniciar "));

    expect(whatsapp.sent.at(-1)!.text).toBe(RESET_MESSAGE);
    expect(conversations.history("5562999990000")).toEqual([]);
  });

  it("stops answering above the rate limit", async () => {
    const { handler, whatsapp, questions } = setup({ limit: 2 });

    for (const text of ["1", "2", "3"]) {
      await handler.handle(message(text));
    }

    expect(questions).toEqual(["1", "2"]);
    expect(whatsapp.sent.at(-1)!.text).toBe(RATE_LIMIT_MESSAGE);
  });

  it("sends a friendly fallback when the model fails", async () => {
    const { handler, whatsapp } = setup({ fail: true });

    await handler.handle(message("hi"));

    expect(whatsapp.sent).toEqual([{ to: "5562999990000", text: FALLBACK_MESSAGE }]);
  });

  it("truncates very long messages", async () => {
    const { handler, questions } = setup();

    await handler.handle(message("a".repeat(5000)));

    expect(questions[0]).toHaveLength(1000);
  });

  it("never logs the raw phone number", () => {
    expect(hashUser("5562999990000")).toMatch(/^[0-9a-f]{10}$/);
    expect(hashUser("5562999990000")).not.toContain("5562");
  });
});
