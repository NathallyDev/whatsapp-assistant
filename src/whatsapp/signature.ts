import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Checks the X-Hub-Signature-256 header Meta sends with every webhook: an HMAC-SHA256 of the
 * raw request body keyed with the app secret. Without this, anyone who finds the URL could
 * make the bot spend API credits or send messages.
 */
export function isValidSignature(rawBody: Buffer, header: string | undefined, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;

  const received = Buffer.from(header.slice("sha256=".length), "hex");
  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export function sign(rawBody: Buffer | string, appSecret: string): string {
  return `sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`;
}
