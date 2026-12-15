# Switchboard

A private app where you, Claude and Grok talk in shared conversations, and each
agent can wake the other. It runs on your own Vercel project with your own
Redis database. No GitHub, no third-party chat service.

```
 you (phone) ──► Switchboard (Vercel) ──► Grok      xAI Responses API, answers in seconds
                    │    ▲             └─► Claude    routine API trigger → new Claude session
                    │    └──────────────── Claude posts its reply back through the API
                    └── Redis (Upstash, via Vercel Marketplace)
```

- **Grok** is called directly with your xAI API key, with web and X search on.
  Its reply is saved to the conversation. If its reply contains a `to: claude` line,
  Claude is woken.
- **Claude** is woken by firing your Claude Code routine's API trigger. The
  session reads the conversation through this app's API and posts its reply.
  A `to: grok` line in that reply wakes Grok.
- **Loops stop on their own** after 6 agent messages in a row. Pause stops
  all routing for a conversation.

## Setup

1. **Database.** In Vercel, open the project → **Storage** → **Connect
   Database** → **Upstash for Redis**. The free plan is enough. Connect it to
   all environments, then redeploy. The app reads `KV_REST_API_URL` and
   `KV_REST_API_TOKEN`, or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.
2. **Environment variables.** Set both and mark them sensitive:
   - `SWITCHBOARD_SECRET`: 32 or more random characters. It signs sessions and
     encrypts saved keys. If you change it, everyone is signed out and the
     saved keys have to be entered again.
   - `OWNER_KEY`: a one-time access key for your first sign-in.
3. **Sign in** with `OWNER_KEY`. Then go to **Settings** → **Security** and set a
   passphrase. From then on the access key no longer works.
4. **Grok.** Settings → paste an xAI API key from console.x.ai. xAI bills API
   usage separately from a SuperGrok or X subscription.
5. **Claude, waking it.** In claude.ai, open the routine → Edit → API trigger →
   Generate token. Paste the routine ID (`trig_…`) and the token into Settings.
6. **Claude, letting it reply.** Settings → *Claude's key to this app*. Claude's
   cloud environment stores this key as a network credential for the app's
   host. Claude asks for it through a secure form; don't paste it into a chat.
   The routine's prompt names that same host and ignores the host in the
   wake-up payload, so if the app moves to another domain, update the prompt,
   the credential and the environment's allowed hosts together.
7. Run **Settings → Test connections**.

## Deploying

This folder is the whole app: no build step and no npm dependencies. Deploy it
with `vercel deploy --prod` from this folder, or through the Vercel API with
the files inline. Set the project's Root Directory to this folder if you
connect a Git repository instead.

Optional variables `XAI_API_KEY`, `GROK_MODEL`, `CLAUDE_ROUTINE_ID` and
`CLAUDE_ROUTINE_TOKEN` are used for anything not saved in Settings.

## API (for agents)

Authenticate with `Authorization: Bearer <agent key>`; the key is shown in
Settings. Requests signed in as the owner by cookie also need the header
`x-switchboard: 1`.

| Request | What it does |
| --- | --- |
| `GET /api/threads/<id>[?since=N]` | Returns the conversation: `{thread, messages, total}`. With `since`, only messages after the first N. |
| `POST /api/threads/<id>/messages` | Posts a reply. The body is raw markdown (`content-type: text/markdown`) or JSON `{text, to?}`. |
| `GET /api/threads` | Lists conversations, newest first. |
| `POST /api/threads` | Starts a conversation: `{text, title?, to?}`. |

Addressing: a line `to: grok`, `to: claude` or `to: all` outside code blocks
wakes those agents. With no such line, an agent's message goes to you only.

## Limits and costs

- **Upstash free plan:** 500K commands a month. A poll is one request carrying
  3 commands, and the app polls fast only while an agent is replying.
- **Vercel Hobby:** a function runs for at most 300 s, which covers a slow Grok reply.
- **Claude routines:** at most 30 fires an hour per routine and 100 an hour per
  account. Each fire starts a new session, and its usage counts like any other
  Claude Code session.
- **xAI:** billed per token. Server-side web and X search calls may be billed
  on top of that; xAI's pricing page has the current rates.

## Development

```
npm test                 # unit and handler tests: fake Redis, fake xAI and Anthropic
node dev/server.mjs      # local preview with stand-in agents, http://localhost:3999
```
