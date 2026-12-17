import type { ChatMessage, LlmProvider } from "../llm/types.js";
import type { SearchResult, VectorStore } from "../rag/vector-store.js";
import { SYSTEM_PROMPT, buildUserTurn } from "./prompts.js";

export interface AssistantOptions {
  topK: number;
  minScore: number;
  maxOutputTokens?: number;
}

export interface AssistantReply {
  text: string;
  sources: SearchResult[];
}

/** Retrieval-augmented answers: find the relevant knowledge, then let the model write the reply. */
export class Assistant {
  constructor(
    private readonly llm: LlmProvider,
    private readonly store: VectorStore,
    private readonly options: AssistantOptions,
  ) {}

  async answer(question: string, history: ChatMessage[] = []): Promise<AssistantReply> {
    const sources = await this.retrieve(question, history);

    // Earlier turns are sent as plain text; only the newest one carries the retrieved context.
    const messages: ChatMessage[] = [...history, { role: "user", text: buildUserTurn(question, sources) }];
    const text = await this.llm.generate({
      system: SYSTEM_PROMPT,
      messages,
      maxOutputTokens: this.options.maxOutputTokens ?? 600,
    });
    return { text, sources };
  }

  /**
   * Follow-ups like "and what technologies did she use there?" mean little on their own,
   * so the previous visitor message is added to the search query.
   */
  private async retrieve(question: string, history: ChatMessage[]): Promise<SearchResult[]> {
    const previousQuestion = [...history].reverse().find((message) => message.role === "user")?.text;
    const query = previousQuestion ? `${previousQuestion}\n${question}` : question;
    const [vector] = await this.llm.embed([query], "query");
    if (!vector) return [];
    return this.store.search(vector, this.options.topK, this.options.minScore);
  }
}
