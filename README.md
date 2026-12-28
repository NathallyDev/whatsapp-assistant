# Portfolio WhatsApp Assistant

![CI](https://github.com/NathallyDev/portfolio-whatsapp-assistant/actions/workflows/ci.yml/badge.svg)
![Node](https://img.shields.io/badge/Node.js-22-informational)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-informational)
![Gemini](https://img.shields.io/badge/Google-Gemini-informational)
![License](https://img.shields.io/badge/license-MIT-informational)

A WhatsApp chatbot that answers questions about my career (experience, education, research, projects and
skills) for recruiters and visitors of my [portfolio](https://nathallydev.github.io/Portfolio/).

It uses **retrieval-augmented generation (RAG)**: the answers are based only on a small knowledge base
written in Markdown, so the bot doesn't make things up about me. It replies in the visitor's language.

```
Visitor: What does she do at Partnner?
Bot:     Náthally is a Software Assistant at Partnner Automação Industrial since 2025. She builds
         warehouse monitoring systems, Node.js back ends running in Docker and Ladder programs for PLCs.
```

## How it works

```mermaid
sequenceDiagram
    participant V as Visitor (WhatsApp)
    participant M as Meta Cloud API
    participant B as Bot (Express)
    participant G as Google Gemini

    V->>M: message
    M->>B: POST /webhook (signed)
    B-->>M: 200 OK (immediately)
    B->>M: mark as read + typing indicator
    B->>G: embed the question
    B->>B: find the closest chunks in the vector index
    B->>G: generate answer (system rules + context + history)
    B->>M: send reply
    M->>V: answer
```

1. **Ingestion:** the Markdown files in [`knowledge/`](knowledge) are split by section, embedded with
   `gemini-embedding-001` and saved to `data/index.json`. This happens automatically on startup whenever
   the files change.
2. **Retrieval:** each question is embedded and compared with every chunk (cosine similarity). The best
   matches become the context. Follow-up questions are searched together with the previous one, so
   "and what technologies did she use there?" still finds the right project.
3. **Generation:** Gemini writes a short WhatsApp-style reply following strict rules: use only the
   context, say so when it doesn't know, stay on topic, never reveal private data.

## Features

- Official **WhatsApp Cloud API** with webhook signature verification (`X-Hub-Signature-256`)
- **RAG** with Gemini embeddings and a zero-infrastructure JSON vector index
- Conversation memory per number (last turns, expires after inactivity), `reiniciar` / `reset` command
- Rate limiting per number, duplicate-delivery protection and message length caps
- Replies in the visitor's language; long answers split into several messages
- Phone numbers are hashed in logs; message text is never logged
- Terminal chat (`npm run chat`) to test the bot without WhatsApp
- Unit and HTTP tests with fakes (no API calls), CI and Docker image

## Tech stack

| | |
|---|---|
| Runtime | Node.js 22, TypeScript (strict) |
| HTTP | Express 5 |
| AI | Google Gemini (`@google/genai`): chat + `gemini-embedding-001` |
| Messaging | WhatsApp Cloud API (Meta Graph API) |
| Validation | Zod (environment variables, index file) |
| Logs | Pino |
| Tests | Vitest, Supertest |
| DevOps | Docker, GitHub Actions |

## Getting started

### 1. Install and configure

```bash
git clone https://github.com/NathallyDev/portfolio-whatsapp-assistant.git
cd portfolio-whatsapp-assistant
npm install
cp .env.example .env
```

Get a Gemini API key at [Google AI Studio](https://aistudio.google.com/apikey) and put it in `GEMINI_API_KEY`.

### 2. Try it in the terminal

```bash
npm run chat              # add -- --sources to see which chunks were used
```

Only `GEMINI_API_KEY` is needed for this. The first run builds the index.

### 3. Connect WhatsApp

1. Create an app at [Meta for Developers](https://developers.facebook.com/apps) (type **Business**) and add
   the **WhatsApp** product.
2. In **WhatsApp > API Setup**, copy the **temporary access token** and the **Phone number ID** to `.env`
   (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`). Add your own phone as a test recipient.
3. In **App settings > Basic**, copy the **App secret** to `WHATSAPP_APP_SECRET`.
4. Choose any random string for `WHATSAPP_VERIFY_TOKEN`.
5. Start the bot and expose it with an HTTPS tunnel:

   ```bash
   npm run dev
   npx cloudflared tunnel --url http://localhost:3000     # or: ngrok http 3000
   ```

6. In **WhatsApp > Configuration**, set the callback URL to `https://<your-tunnel>/webhook`, the verify
   token to the same `WHATSAPP_VERIFY_TOKEN`, and subscribe to the **messages** field.
7. Send a message to the test number. 🎉

> The temporary token expires in 24 hours. For a permanent setup, create a **System User** in Meta
> Business Settings and generate a token with the `whatsapp_business_messaging` permission. The test
> number can only talk to a few registered numbers; to open the bot to everyone, add a real phone number
> to the WhatsApp Business account. Check Meta's current WhatsApp pricing before going public.

### 4. Deploy

Any host with HTTPS that runs Docker or Node.js works (Render, Railway, Fly.io, a VPS, etc.):

```bash
docker build -t portfolio-whatsapp-assistant .
docker run --env-file .env -p 3000:3000 portfolio-whatsapp-assistant
```

Then point the Meta webhook to `https://<your-domain>/webhook`.

To add a "Chat on WhatsApp" button to the portfolio, link to
`https://wa.me/<number-with-country-code>?text=Hi!%20I'd%20like%20to%20know%20more%20about%20Náthally`.

## Updating what the bot knows

Edit or add `.md` files in [`knowledge/`](knowledge) and restart (or run `npm run ingest`). Tips:

- One topic per section, with a descriptive heading: headings are embedded with the text.
- Write facts plainly, with dates and names. The bot can only say what is written there.
- Test with `npm run chat -- --sources` to see which sections each question retrieves.

## Configuration

| Variable | Default | Description |
|---|---|---|
| `GEMINI_API_KEY` | — | Google AI Studio key (required) |
| `GEMINI_CHAT_MODEL` | `gemini-3.5-flash` | Model that writes the answers |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` | Embedding model |
| `EMBEDDING_DIMENSIONS` | `768` | Vector size |
| `WHATSAPP_ACCESS_TOKEN` | — | Meta access token (required) |
| `WHATSAPP_PHONE_NUMBER_ID` | — | Sender phone number id (required) |
| `WHATSAPP_APP_SECRET` | — | Used to verify webhook signatures (required) |
| `WHATSAPP_VERIFY_TOKEN` | — | Shared secret for webhook registration (required) |
| `GRAPH_API_VERSION` | `v23.0` | Meta Graph API version |
| `RETRIEVAL_TOP_K` | `4` | Chunks sent as context |
| `RETRIEVAL_MIN_SCORE` | `0.35` | Minimum similarity for a chunk to count |
| `HISTORY_MAX_TURNS` | `6` | Turns remembered per number |
| `HISTORY_TTL_MINUTES` | `30` | Inactivity before a conversation is forgotten |
| `RATE_LIMIT_MAX_MESSAGES` / `RATE_LIMIT_WINDOW_SECONDS` | `10` / `60` | Per-number limit |

## Project structure

```
src/
├── index.ts               # wires everything and starts the server
├── server.ts              # Express app: /webhook and /health
├── config.ts              # environment validation (Zod)
├── whatsapp/              # webhook router, payload parsing, signature check, Cloud API client
├── rag/                   # Markdown chunker, vector math, JSON vector store, indexer
├── llm/                   # provider interface + Gemini implementation
├── bot/                   # assistant (RAG), prompts, message handler, memory, rate limiter
└── scripts/               # ingest and terminal chat
knowledge/                 # what the bot knows about me (Markdown)
test/                      # Vitest suites and fakes
```

The model provider sits behind a small `LlmProvider` interface, so the tests use a fake and another
provider could be added without touching the bot logic.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start with reload |
| `npm run chat` | Chat in the terminal |
| `npm run ingest` | Rebuild the vector index |
| `npm test` | Run the tests |
| `npm run coverage` | Tests with coverage report |
| `npm run build` / `npm start` | Compile and run in production |

## License

[MIT](LICENSE) © Náthally Lima Arruda
