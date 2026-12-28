import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

  // Google Gemini
  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required"),
  GEMINI_CHAT_MODEL: z.string().default("gemini-3.5-flash"),
  GEMINI_EMBEDDING_MODEL: z.string().default("gemini-embedding-001"),
  EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(768),

  // WhatsApp Cloud API (Meta)
  WHATSAPP_ACCESS_TOKEN: z.string().min(1, "WHATSAPP_ACCESS_TOKEN is required"),
  WHATSAPP_PHONE_NUMBER_ID: z.string().min(1, "WHATSAPP_PHONE_NUMBER_ID is required"),
  WHATSAPP_VERIFY_TOKEN: z.string().min(1, "WHATSAPP_VERIFY_TOKEN is required"),
  WHATSAPP_APP_SECRET: z.string().min(1, "WHATSAPP_APP_SECRET is required"),
  GRAPH_API_VERSION: z.string().default("v23.0"),

  // Knowledge base and retrieval
  KNOWLEDGE_DIR: z.string().default("knowledge"),
  INDEX_PATH: z.string().default("data/index.json"),
  RETRIEVAL_TOP_K: z.coerce.number().int().positive().default(4),
  RETRIEVAL_MIN_SCORE: z.coerce.number().min(-1).max(1).default(0.35),

  // Conversation and abuse protection
  HISTORY_MAX_TURNS: z.coerce.number().int().nonnegative().default(6),
  HISTORY_TTL_MINUTES: z.coerce.number().int().positive().default(30),
  RATE_LIMIT_MAX_MESSAGES: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
});

export type Config = z.infer<typeof envSchema>;

/** Settings the offline scripts need (no WhatsApp credentials). */
const scriptSchema = envSchema.pick({
  LOG_LEVEL: true,
  GEMINI_API_KEY: true,
  GEMINI_CHAT_MODEL: true,
  GEMINI_EMBEDDING_MODEL: true,
  EMBEDDING_DIMENSIONS: true,
  KNOWLEDGE_DIR: true,
  INDEX_PATH: true,
  RETRIEVAL_TOP_K: true,
  RETRIEVAL_MIN_SCORE: true,
  HISTORY_MAX_TURNS: true,
});

export type ScriptConfig = z.infer<typeof scriptSchema>;

function parse<T extends z.ZodType>(schema: T, env: NodeJS.ProcessEnv): z.infer<T> {
  const result = schema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid configuration:\n${problems.join("\n")}\nSee .env.example.`);
  }
  return result.data;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return parse(envSchema, env);
}

export function loadScriptConfig(env: NodeJS.ProcessEnv = process.env): ScriptConfig {
  return parse(scriptSchema, env);
}
