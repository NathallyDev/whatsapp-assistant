import { GoogleGenAI } from "@google/genai";
import { normalize } from "../rag/vector-math.js";
import type { EmbeddingTask, GenerateRequest, LlmProvider } from "./types.js";

/** The Gemini API accepts at most 100 texts per embedding request. */
const EMBEDDING_BATCH_SIZE = 100;

const TASK_TYPES: Record<EmbeddingTask, string> = {
  document: "RETRIEVAL_DOCUMENT",
  query: "RETRIEVAL_QUERY",
};

export interface GeminiOptions {
  apiKey: string;
  chatModel: string;
  embeddingModel: string;
  embeddingDimensions: number;
}

export class GeminiProvider implements LlmProvider {
  private readonly ai: GoogleGenAI;

  constructor(private readonly options: GeminiOptions) {
    this.ai = new GoogleGenAI({ apiKey: options.apiKey });
  }

  async embed(texts: string[], task: EmbeddingTask): Promise<number[][]> {
    const vectors: number[][] = [];
    for (let start = 0; start < texts.length; start += EMBEDDING_BATCH_SIZE) {
      const batch = texts.slice(start, start + EMBEDDING_BATCH_SIZE);
      const response = await this.ai.models.embedContent({
        model: this.options.embeddingModel,
        contents: batch,
        config: {
          taskType: TASK_TYPES[task],
          outputDimensionality: this.options.embeddingDimensions,
        },
      });
      const embeddings = response.embeddings ?? [];
      if (embeddings.length !== batch.length) {
        throw new Error(`Expected ${batch.length} embeddings, got ${embeddings.length}`);
      }
      // Reduced-dimension Gemini embeddings are not unit length; normalizing makes cosine = dot product.
      vectors.push(...embeddings.map((embedding) => normalize(embedding.values ?? [])));
    }
    return vectors;
  }

  async generate(request: GenerateRequest): Promise<string> {
    const response = await this.ai.models.generateContent({
      model: this.options.chatModel,
      contents: request.messages.map((message) => ({
        role: message.role === "assistant" ? "model" : "user",
        parts: [{ text: message.text }],
      })),
      config: {
        systemInstruction: request.system,
        maxOutputTokens: request.maxOutputTokens,
      },
    });
    const text = response.text?.trim();
    if (!text) {
      throw new Error("Gemini returned an empty response");
    }
    return text;
  }
}
