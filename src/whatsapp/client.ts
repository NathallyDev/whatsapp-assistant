/** WhatsApp rejects text messages longer than 4096 characters. */
export const MAX_MESSAGE_LENGTH = 4096;

export interface WhatsAppClient {
  sendText(to: string, text: string): Promise<void>;
  markAsRead(messageId: string): Promise<void>;
}

export interface CloudApiOptions {
  accessToken: string;
  phoneNumberId: string;
  graphApiVersion: string;
  fetch?: typeof fetch;
}

export class WhatsAppApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super(`WhatsApp API request failed with status ${status}`);
  }
}

/** Sends messages through Meta's WhatsApp Cloud API (Graph API). */
export class CloudApiClient implements WhatsAppClient {
  private readonly url: string;
  private readonly fetch: typeof fetch;

  constructor(private readonly options: CloudApiOptions) {
    this.url = `https://graph.facebook.com/${options.graphApiVersion}/${options.phoneNumberId}/messages`;
    this.fetch = options.fetch ?? globalThis.fetch;
  }

  async sendText(to: string, text: string): Promise<void> {
    for (const part of splitMessage(text)) {
      await this.post({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: { body: part, preview_url: true },
      });
    }
  }

  /** Shows the blue ticks and the "typing…" indicator while the answer is generated. */
  async markAsRead(messageId: string): Promise<void> {
    await this.post({
      messaging_product: "whatsapp",
      status: "read",
      message_id: messageId,
      typing_indicator: { type: "text" },
    });
  }

  private async post(body: unknown): Promise<void> {
    const response = await this.fetch(this.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.options.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      throw new WhatsAppApiError(response.status, await response.text());
    }
  }
}

/** Splits long text into WhatsApp-sized parts, preferring paragraph, then line, then word boundaries. */
export function splitMessage(text: string, maxLength = MAX_MESSAGE_LENGTH): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > maxLength) {
    const window = rest.slice(0, maxLength);
    const boundary = ["\n\n", "\n", " "]
      .map((separator) => window.lastIndexOf(separator))
      .find((index) => index > maxLength / 2);
    const end = boundary ?? maxLength;
    parts.push(rest.slice(0, end).trimEnd());
    rest = rest.slice(end).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}
