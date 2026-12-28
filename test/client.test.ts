import { describe, expect, it, vi } from "vitest";
import { CloudApiClient, WhatsAppApiError, splitMessage } from "../src/whatsapp/client.js";

function fakeFetch(status = 200) {
  return vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response("{}", { status }));
}

function client(fetch: ReturnType<typeof fakeFetch>) {
  return new CloudApiClient({
    accessToken: "TOKEN",
    phoneNumberId: "PHONE_ID",
    graphApiVersion: "v23.0",
    fetch: fetch as unknown as typeof globalThis.fetch,
  });
}

describe("CloudApiClient", () => {
  it("sends a text message to the Graph API", async () => {
    const fetch = fakeFetch();

    await client(fetch).sendText("5562999990000", "Hello");

    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://graph.facebook.com/v23.0/PHONE_ID/messages");
    expect(init!.headers).toMatchObject({ Authorization: "Bearer TOKEN" });
    expect(JSON.parse(init!.body as string)).toMatchObject({
      messaging_product: "whatsapp",
      to: "5562999990000",
      type: "text",
      text: { body: "Hello" },
    });
  });

  it("marks messages as read", async () => {
    const fetch = fakeFetch();
    await client(fetch).markAsRead("wamid.1");
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toMatchObject({
      status: "read",
      message_id: "wamid.1",
    });
  });

  it("throws on API errors", async () => {
    await expect(client(fakeFetch(401)).sendText("1", "x")).rejects.toBeInstanceOf(WhatsAppApiError);
  });

  it("sends long answers in several messages", async () => {
    const fetch = fakeFetch();
    await client(fetch).sendText("1", "word ".repeat(1000));
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("splitMessage", () => {
  it("keeps short text intact", () => {
    expect(splitMessage("hello")).toEqual(["hello"]);
  });

  it("prefers paragraph boundaries", () => {
    const first = "a".repeat(60);
    const second = "b".repeat(30);
    expect(splitMessage(`${first}\n\n${second}`, 80)).toEqual([first, second]);
  });

  it("cuts very long words when there is no boundary", () => {
    const parts = splitMessage("x".repeat(250), 100);
    expect(parts.map((p) => p.length)).toEqual([100, 100, 50]);
  });
});
