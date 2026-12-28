import { pino, type Logger } from "pino";

export type { Logger };

export function createLogger(level: string, pretty = process.env.NODE_ENV === "development"): Logger {
  return pino({
    level,
    // Never log message contents or tokens in production logs.
    redact: ["req.headers.authorization", "*.accessToken", "*.text"],
    ...(pretty ? { transport: { target: "pino-pretty", options: { colorize: true } } } : {}),
  });
}
