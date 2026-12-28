/** The parts of the WhatsApp Cloud API webhook payload this bot uses. */
export interface WebhookPayload {
  object?: string;
  entry?: {
    id?: string;
    changes?: {
      field?: string;
      value?: {
        messaging_product?: string;
        metadata?: { phone_number_id?: string; display_phone_number?: string };
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        messages?: WebhookMessage[];
        statuses?: unknown[];
      };
    }[];
  }[];
}

export interface WebhookMessage {
  id: string;
  from: string;
  timestamp?: string;
  type: string;
  text?: { body?: string };
  interactive?: {
    type?: string;
    button_reply?: { id?: string; title?: string };
    list_reply?: { id?: string; title?: string };
  };
}

export interface IncomingMessage {
  id: string;
  /** Sender's WhatsApp id (phone number in international format, digits only). */
  from: string;
  /** Text content; undefined for audio, images, stickers, etc. */
  text?: string;
  type: string;
  senderName?: string;
  /** Meta's phone number id that received the message. */
  phoneNumberId?: string;
}
