import express, { type Express } from "express";
import type { Logger } from "pino";
import { createWebhookRouter } from "./whatsapp/webhook.js";
import type { IncomingMessage } from "./whatsapp/types.js";

export interface AppOptions {
  verifyToken: string;
  appSecret: string;
  logger: Logger;
  onMessage: (message: IncomingMessage) => Promise<void>;
  health?: () => Record<string, unknown>;
}

export function createApp(options: AppOptions): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", ...options.health?.() });
  });

  app.use("/webhook", createWebhookRouter(options));

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  return app;
}
