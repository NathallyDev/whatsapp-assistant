import { loadDotEnv } from "./env.js";
import { Assistant } from "./bot/assistant.js";
import { ConversationStore } from "./bot/conversation-store.js";
import { MessageHandler } from "./bot/message-handler.js";
import { RateLimiter } from "./bot/rate-limiter.js";
import { loadConfig } from "./config.js";
import { GeminiProvider } from "./llm/gemini.js";
import { createLogger } from "./logger.js";
import { ensureIndex } from "./rag/indexer.js";
import { createApp } from "./server.js";
import { CloudApiClient } from "./whatsapp/client.js";

loadDotEnv();

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.LOG_LEVEL);

  const llm = new GeminiProvider({
    apiKey: config.GEMINI_API_KEY,
    chatModel: config.GEMINI_CHAT_MODEL,
    embeddingModel: config.GEMINI_EMBEDDING_MODEL,
    embeddingDimensions: config.EMBEDDING_DIMENSIONS,
  });

  const store = await ensureIndex(
    llm,
    {
      knowledgeDir: config.KNOWLEDGE_DIR,
      indexPath: config.INDEX_PATH,
      embeddingModel: config.GEMINI_EMBEDDING_MODEL,
      dimensions: config.EMBEDDING_DIMENSIONS,
    },
    logger,
  );

  const conversations = new ConversationStore(config.HISTORY_MAX_TURNS, config.HISTORY_TTL_MINUTES * 60_000);
  const rateLimiter = new RateLimiter(config.RATE_LIMIT_MAX_MESSAGES, config.RATE_LIMIT_WINDOW_SECONDS * 1000);

  const handler = new MessageHandler({
    assistant: new Assistant(llm, store, { topK: config.RETRIEVAL_TOP_K, minScore: config.RETRIEVAL_MIN_SCORE }),
    whatsapp: new CloudApiClient({
      accessToken: config.WHATSAPP_ACCESS_TOKEN,
      phoneNumberId: config.WHATSAPP_PHONE_NUMBER_ID,
      graphApiVersion: config.GRAPH_API_VERSION,
    }),
    conversations,
    rateLimiter,
    logger,
  });

  const app = createApp({
    verifyToken: config.WHATSAPP_VERIFY_TOKEN,
    appSecret: config.WHATSAPP_APP_SECRET,
    logger,
    onMessage: (message) => handler.handle(message),
    health: () => ({ chunks: store.size, activeConversations: conversations.size }),
  });

  const cleanup = setInterval(() => {
    conversations.prune();
    rateLimiter.prune();
  }, 5 * 60_000);
  cleanup.unref();

  const server = app.listen(config.PORT, () => {
    logger.info({ port: config.PORT, model: config.GEMINI_CHAT_MODEL }, "WhatsApp assistant is running");
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, "Shutting down");
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
