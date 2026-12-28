export type EmbeddingTask = "document" | "query";

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

export interface GenerateRequest {
  system: string;
  messages: ChatMessage[];
  maxOutputTokens?: number;
}

/**
 * What the assistant needs from a model provider. Keeping it this small makes the provider
 * easy to replace and lets the tests run with a fake instead of calling a real API.
 */
export interface LlmProvider {
  embed(texts: string[], task: EmbeddingTask): Promise<number[][]>;
  generate(request: GenerateRequest): Promise<string>;
}
