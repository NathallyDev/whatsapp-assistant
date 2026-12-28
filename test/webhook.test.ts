import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/server.js";
import { extractMessages } from "../src/whatsapp/parse.js";
import { isValidSignature, sign } from "../src/whatsapp/signature.js";
import type { IncomingMessage, WebhookPayload } from "../src/whatsapp/types.js";
import { silentLogger } from "./fakes.js";

const APP_SECRET = "test-app-secret";
const VERIFY_TOKEN = "test-verify-token";

function textPayload(text: string, id = "wamid.ABC"): WebhookPayload {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "WABA_ID",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { phone_number_id: "PHONE_ID", display_phone_number: "15550000000" },
              contacts: [{ wa_id: "5562999990000", profile: { name: "Recruiter" } }],
              messages: [{ id, from: "5562999990000", timestamp: "1765900000", type: "text", text: { body: text } }],
            },
          },
        ],
      },
    ],
  };
}

function setup() {
  const received: IncomingMessage[] = [];
  const onMessage = vi.fn(async (message: IncomingMessage) => {
    received.push(message);
  });
  const app = createApp({ verifyToken: VERIFY_TOKEN, appSecret: APP_SECRET, logger: silentLogger, onMessage });
  return { app, received, onMessage };
}

describe("extractMessages", () => {
  it("reads text messages with the sender's name", () => {
    expect(extractMessages(textPayload("  Hello! "))).toEqual([
      {
        id: "wamid.ABC",
        from: "5562999990000",
        type: "text",
        text: "Hello!",
        senderName: "Recruiter",
        phoneNumberId: "PHONE_ID",
      },
    ]);
  });

  it("ignores status updates and other objects", () => {
    expect(
      extractMessages({
        object: "whatsapp_business_account",
        entry: [{ changes: [{ field: "messages", value: { statuses: [{ status: "delivered" }] } }] }],
      }),
    ).toEqual([]);
    expect(extractMessages({ object: "page" })).toEqual([]);
  });

  it("keeps non-text messages without text", () => {
    const payload = textPayload("x");
    payload.entry![0]!.changes![0]!.value!.messages = [{ id: "wamid.IMG", from: "1", type: "image" }];
    expect(extractMessages(payload)[0]).toMatchObject({ type: "image", text: undefined });
  });
});

describe("signature", () => {
  it("accepts the HMAC of the raw body and rejects anything else", () => {
    const body = Buffer.from('{"a":1}');
    expect(isValidSignature(body, sign(body, APP_SECRET), APP_SECRET)).toBe(true);
    expect(isValidSignature(body, sign(body, "other-secret"), APP_SECRET)).toBe(false);
    expect(isValidSignature(body, "sha256=abc", APP_SECRET)).toBe(false);
    expect(isValidSignature(body, undefined, APP_SECRET)).toBe(false);
  });
});

describe("webhook routes", () => {
  it("answers Meta's verification challenge", async () => {
    const { app } = setup();
    const response = await request(app)
      .get("/webhook")
      .query({ "hub.mode": "subscribe", "hub.verify_token": VERIFY_TOKEN, "hub.challenge": "12345" });

    expect(response.status).toBe(200);
    expect(response.text).toBe("12345");
  });

  it("refuses verification with the wrong token", async () => {
    const { app } = setup();
    const response = await request(app)
      .get("/webhook")
      .query({ "hub.mode": "subscribe", "hub.verify_token": "wrong", "hub.challenge": "12345" });

    expect(response.status).toBe(403);
  });

  it("accepts signed messages and hands them to the bot", async () => {
    const { app, received } = setup();
    const body = JSON.stringify(textPayload("Hi"));

    const response = await request(app)
      .post("/webhook")
      .set("Content-Type", "application/json")
      .set("X-Hub-Signature-256", sign(body, APP_SECRET))
      .send(body);

    expect(response.status).toBe(200);
    await vi.waitFor(() => expect(received).toHaveLength(1));
    expect(received[0]!.text).toBe("Hi");
  });

  it("rejects unsigned or tampered requests", async () => {
    const { app, onMessage } = setup();
    const body = JSON.stringify(textPayload("Hi"));

    const unsigned = await request(app).post("/webhook").set("Content-Type", "application/json").send(body);
    const tampered = await request(app)
      .post("/webhook")
      .set("Content-Type", "application/json")
      .set("X-Hub-Signature-256", sign(body, APP_SECRET))
      .send(body.replace("Hi", "Hacked"));

    expect(unsigned.status).toBe(401);
    expect(tampered.status).toBe(401);
    expect(onMessage).not.toHaveBeenCalled();
  });

  it("exposes a health check", async () => {
    const { app } = setup();
    const response = await request(app).get("/health");
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
  });
});
