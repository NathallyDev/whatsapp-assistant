import express, { Router, type Request } from "express";
import type { Logger } from "pino";
import { extractMessages } from "./parse.js";
import { isValidSignature } from "./signature.js";
import type { IncomingMessage, WebhookPayload } from "./types.js";

export interface WebhookOptions {
  verifyToken: string;
  appSecret: string;
  logger: Logger;
  onMessage: (message: IncomingMessage) => Promise<void>;
}

type RawBodyRequest = Request & { rawBody?: Buffer };

export function createWebhookRouter(options: WebhookOptions): Router {
  const router = Router();

  // Meta calls this once, when the webhook URL is registered in the app dashboard.
  router.get("/", (req, res) => {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];

    if (mode === "subscribe" && token === options.verifyToken && typeof challenge === "string") {
      options.logger.info("Webhook verified by Meta");
      res.status(200).type("text/plain").send(challenge);
      return;
    }
    res.sendStatus(403);
  });

  router.post(
    "/",
    // Keep the exact bytes: the signature is computed over the raw body, not the parsed JSON.
    express.json({
      limit: "1mb",
      verify: (req, _res, buffer) => {
        (req as RawBodyRequest).rawBody = Buffer.from(buffer);
      },
    }),
    (req: RawBodyRequest, res) => {
      const signature = req.get("x-hub-signature-256");
      if (!req.rawBody || !isValidSignature(req.rawBody, signature, options.appSecret)) {
        options.logger.warn("Rejected webhook with an invalid signature");
        res.sendStatus(401);
        return;
      }

      const messages = extractMessages(req.body as WebhookPayload);

      // Acknowledge right away: Meta retries webhooks that take too long to answer,
      // and generating a reply can take a few seconds.
      res.sendStatus(200);

      for (const message of messages) {
        options.onMessage(message).catch((error) => {
          options.logger.error({ err: error }, "Unhandled error while processing a message");
        });
      }
    },
  );

  return router;
}
