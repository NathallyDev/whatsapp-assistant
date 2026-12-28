import type { IncomingMessage, WebhookMessage, WebhookPayload } from "./types.js";

/**
 * Flattens a webhook payload into the user messages it carries. Delivery/read status
 * updates arrive on the same webhook and are ignored.
 */
export function extractMessages(payload: WebhookPayload): IncomingMessage[] {
  if (payload.object !== "whatsapp_business_account") return [];

  const messages: IncomingMessage[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "messages" || !change.value) continue;
      const { messages: raw = [], contacts = [], metadata } = change.value;
      for (const message of raw) {
        if (!message?.id || !message.from) continue;
        const contact = contacts.find((c) => c.wa_id === message.from);
        messages.push({
          id: message.id,
          from: message.from,
          type: message.type,
          text: textOf(message),
          senderName: contact?.profile?.name,
          phoneNumberId: metadata?.phone_number_id,
        });
      }
    }
  }
  return messages;
}

function textOf(message: WebhookMessage): string | undefined {
  if (message.type === "text") return message.text?.body?.trim() || undefined;
  if (message.type === "interactive") {
    return message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title;
  }
  return undefined;
}
