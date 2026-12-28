import { pino } from "pino";
import type { EmbeddingTask, GenerateRequest, LlmProvider } from "../src/llm/types.js";
import { normalize } from "../src/rag/vector-math.js";
import type { WhatsAppClient } from "../src/whatsapp/client.js";

export const silentLogger = pino({ level: "silent" });

const VOCABULARY = ["solar", "hotspot", "partnner", "node", "docker", "ladder", "ifg", "android", "java", "contact"];

/**
 * Deterministic "embedding": counts vocabulary words. Texts about the same topic end up close,
 * which is enough to test retrieval without calling a real model.
 */
export function fakeEmbedding(text: string): number[] {
  const lower = text.toLowerCase();
  return normalize([...VOCABULARY.map((word): number => (lower.includes(word) ? 1 : 0)), 0.01]);
}

export class FakeLlm implements LlmProvider {
  readonly requests: GenerateRequest[] = [];
  readonly embedCalls: { texts: string[]; task: EmbeddingTask }[] = [];
  reply = "fake answer";
  failGenerate = false;

  async embed(texts: string[], task: EmbeddingTask): Promise<number[][]> {
    this.embedCalls.push({ texts, task });
    return texts.map(fakeEmbedding);
  }

  async generate(request: GenerateRequest): Promise<string> {
    this.requests.push(request);
    if (this.failGenerate) throw new Error("model unavailable");
    return this.reply;
  }
}

export class FakeWhatsApp implements WhatsAppClient {
  readonly sent: { to: string; text: string }[] = [];
  readonly read: string[] = [];

  async sendText(to: string, text: string): Promise<void> {
    this.sent.push({ to, text });
  }

  async markAsRead(messageId: string): Promise<void> {
    this.read.push(messageId);
  }
}
