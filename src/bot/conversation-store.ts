import type { ChatMessage } from "../llm/types.js";

interface Conversation {
  messages: ChatMessage[];
  lastActivity: number;
}

/**
 * Short-term memory per WhatsApp number, kept in RAM. Conversations expire after a period of
 * inactivity, and only the last few turns are kept so prompts stay small and cheap.
 */
export class ConversationStore {
  private readonly conversations = new Map<string, Conversation>();

  constructor(
    private readonly maxTurns: number,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  history(userId: string): ChatMessage[] {
    const conversation = this.conversations.get(userId);
    if (!conversation) return [];
    if (this.now() - conversation.lastActivity > this.ttlMs) {
      this.conversations.delete(userId);
      return [];
    }
    return [...conversation.messages];
  }

  append(userId: string, question: string, answer: string): void {
    if (this.maxTurns === 0) return;
    const messages = [
      ...this.history(userId),
      { role: "user", text: question } as const,
      { role: "assistant", text: answer } as const,
    ];
    this.conversations.set(userId, {
      messages: messages.slice(-this.maxTurns * 2),
      lastActivity: this.now(),
    });
  }

  reset(userId: string): void {
    this.conversations.delete(userId);
  }

  /** Removes expired conversations; called periodically so memory doesn't grow forever. */
  prune(): number {
    let removed = 0;
    const now = this.now();
    for (const [userId, conversation] of this.conversations) {
      if (now - conversation.lastActivity > this.ttlMs) {
        this.conversations.delete(userId);
        removed++;
      }
    }
    return removed;
  }

  get size(): number {
    return this.conversations.size;
  }
}
