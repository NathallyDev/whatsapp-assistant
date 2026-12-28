import { describe, expect, it } from "vitest";
import { ConversationStore } from "../src/bot/conversation-store.js";
import { RateLimiter } from "../src/bot/rate-limiter.js";

function clock(start = 0) {
  let now = start;
  return { now: () => now, advance: (ms: number) => (now += ms) };
}

describe("ConversationStore", () => {
  it("keeps only the last N turns", () => {
    const store = new ConversationStore(2, 60_000);
    store.append("u", "q1", "a1");
    store.append("u", "q2", "a2");
    store.append("u", "q3", "a3");

    expect(store.history("u").map((m) => m.text)).toEqual(["q2", "a2", "q3", "a3"]);
  });

  it("forgets conversations after the TTL", () => {
    const time = clock();
    const store = new ConversationStore(5, 1000, time.now);
    store.append("u", "q", "a");

    time.advance(1001);

    expect(store.history("u")).toEqual([]);
  });

  it("prunes expired conversations", () => {
    const time = clock();
    const store = new ConversationStore(5, 1000, time.now);
    store.append("old", "q", "a");
    time.advance(900);
    store.append("new", "q", "a");
    time.advance(200);

    expect(store.prune()).toBe(1);
    expect(store.size).toBe(1);
  });

  it("stores nothing when history is disabled", () => {
    const store = new ConversationStore(0, 1000);
    store.append("u", "q", "a");
    expect(store.history("u")).toEqual([]);
  });

  it("resets a conversation", () => {
    const store = new ConversationStore(5, 1000);
    store.append("u", "q", "a");
    store.reset("u");
    expect(store.history("u")).toEqual([]);
  });
});

describe("RateLimiter", () => {
  it("allows up to the limit inside the window, then blocks", () => {
    const time = clock();
    const limiter = new RateLimiter(2, 1000, time.now);

    expect(limiter.allow("u")).toBe(true);
    expect(limiter.allow("u")).toBe(true);
    expect(limiter.allow("u")).toBe(false);
    expect(limiter.allow("other")).toBe(true);

    time.advance(1000);
    expect(limiter.allow("u")).toBe(true);
  });
});
