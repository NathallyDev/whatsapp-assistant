import { createHash } from "node:crypto";
import type { Logger } from "pino";
import type { IncomingMessage } from "../whatsapp/types.js";
import type { WhatsAppClient } from "../whatsapp/client.js";
import type { Assistant } from "./assistant.js";
import type { ConversationStore } from "./conversation-store.js";
import { FALLBACK_MESSAGE, RATE_LIMIT_MESSAGE, RESET_MESSAGE, UNSUPPORTED_MESSAGE } from "./prompts.js";
import type { RateLimiter } from "./rate-limiter.js";

const RESET_COMMANDS = new Set(["/reset", "reset", "reiniciar", "/reiniciar", "recomeçar"]);
/** Visitor messages are capped so one huge paste can't produce an expensive prompt. */
const MAX_QUESTION_LENGTH = 1000;
/** Meta may deliver the same webhook more than once; remember recent ids to answer only once. */
const SEEN_IDS_CAPACITY = 1000;

export interface MessageHandlerDeps {
  assistant: Pick<Assistant, "answer">;
  whatsapp: WhatsAppClient;
  conversations: ConversationStore;
  rateLimiter: RateLimiter;
  logger: Logger;
}

export class MessageHandler {
  private readonly seenIds = new Set<string>();

  constructor(private readonly deps: MessageHandlerDeps) {}

  async handle(message: IncomingMessage): Promise<void> {
    if (this.alreadySeen(message.id)) return;

    const { assistant, whatsapp, conversations, rateLimiter } = this.deps;
    // Phone numbers are personal data: logs only carry a short hash.
    const logger = this.deps.logger.child({ user: hashUser(message.from), messageId: message.id });

    whatsapp.markAsRead(message.id).catch((error) => logger.debug({ err: error }, "markAsRead failed"));

    try {
      if (!rateLimiter.allow(message.from)) {
        logger.warn("Rate limit reached");
        await whatsapp.sendText(message.from, RATE_LIMIT_MESSAGE);
        return;
      }

      if (!message.text) {
        await whatsapp.sendText(message.from, UNSUPPORTED_MESSAGE);
        return;
      }

      const question = message.text.slice(0, MAX_QUESTION_LENGTH);
      if (RESET_COMMANDS.has(question.trim().toLowerCase())) {
        conversations.reset(message.from);
        await whatsapp.sendText(message.from, RESET_MESSAGE);
        return;
      }

      const started = Date.now();
      const reply = await assistant.answer(question, conversations.history(message.from));
      conversations.append(message.from, question, reply.text);
      await whatsapp.sendText(message.from, reply.text);

      logger.info(
        { ms: Date.now() - started, sources: reply.sources.map((s) => `${s.chunk.id}:${s.score.toFixed(2)}`) },
        "Answered",
      );
    } catch (error) {
      logger.error({ err: error }, "Failed to answer");
      await whatsapp.sendText(message.from, FALLBACK_MESSAGE).catch((sendError) => {
        logger.error({ err: sendError }, "Failed to send the fallback message");
      });
    }
  }

  private alreadySeen(id: string): boolean {
    if (this.seenIds.has(id)) return true;
    this.seenIds.add(id);
    if (this.seenIds.size > SEEN_IDS_CAPACITY) {
      // Sets keep insertion order, so the first value is the oldest.
      const oldest = this.seenIds.values().next().value;
      if (oldest !== undefined) this.seenIds.delete(oldest);
    }
    return false;
  }
}

export function hashUser(phone: string): string {
  return createHash("sha256").update(phone).digest("hex").slice(0, 10);
}
