/**
 * Talk to the assistant in the terminal, without WhatsApp. Handy to tune the knowledge base.
 * Usage: npm run chat            (add --sources to see which chunks were retrieved)
 */
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { Assistant } from "../bot/assistant.js";
import { ConversationStore } from "../bot/conversation-store.js";
import { loadScriptConfig } from "../config.js";
import { loadDotEnv } from "../env.js";
import { GeminiProvider } from "../llm/gemini.js";
import { createLogger } from "../logger.js";
import { ensureIndex } from "../rag/indexer.js";

loadDotEnv();
const config = loadScriptConfig();
const showSources = process.argv.includes("--sources");
const logger = createLogger("warn", false);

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
const assistant = new Assistant(llm, store, { topK: config.RETRIEVAL_TOP_K, minScore: config.RETRIEVAL_MIN_SCORE });
const conversations = new ConversationStore(config.HISTORY_MAX_TURNS, 60 * 60_000);

const rl = createInterface({ input, output });
console.log(`Portfolio assistant (${config.GEMINI_CHAT_MODEL}) — type "reset" to start over, Ctrl+C to quit.\n`);

for (;;) {
  const question = (await rl.question("you > ")).trim();
  if (!question) continue;
  if (question.toLowerCase() === "reset") {
    conversations.reset("cli");
    console.log("(conversation restarted)\n");
    continue;
  }
  try {
    const reply = await assistant.answer(question, conversations.history("cli"));
    conversations.append("cli", question, reply.text);
    console.log(`\nbot > ${reply.text}\n`);
    if (showSources) {
      for (const { chunk, score } of reply.sources) {
        console.log(`      ${score.toFixed(3)}  ${chunk.id}  ${chunk.heading}`);
      }
      console.log();
    }
  } catch (error) {
    console.error(`\n(error) ${error instanceof Error ? error.message : error}\n`);
  }
}
