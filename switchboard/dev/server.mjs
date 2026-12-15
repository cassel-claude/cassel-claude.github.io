// Local preview: serves public/ and the API with Vercel's rewrites and headers,
// using an in-memory Redis and stand-in agents (Grok answers after a moment;
// a fired "Claude" posts a reply through the API a few seconds later).
//   node dev/server.mjs            → http://localhost:3999, access key "dev-access-key-0123456789"
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { wrap, login, threads, thread, settingsHandler, check } from "../lib/app.js";
import { redisStore, redisFromEnv } from "../lib/store.js";
import { agentToken } from "../lib/auth.js";
import { loadSettings } from "../lib/settings.js";
import { fakeRedis, REDIS_ENV, jsonResponse } from "../test/helpers.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const config = JSON.parse(await readFile(join(root, "vercel.json"), "utf8"));
const PORT = Number(process.env.PORT || 3999);
const env = { SWITCHBOARD_SECRET: "dev-secret-".padEnd(48, "x"), OWNER_KEY: "dev-access-key-0123456789", ...REDIS_ENV };
const redis = fakeRedis();
const store = redisStore(redisFromEnv(env, redis.http));
const sleep = ms => new Promise(r => setTimeout(r, ms));

const fakeAgents = async (url, init = {}) => {
  const u = new URL(url);
  const body = init.body ? JSON.parse(init.body) : {};
  if (u.pathname === "/v1/models") return jsonResponse(200, { data: [{ id: "grok-4.7" }] });
  if (u.pathname === "/v1/responses") {
    await sleep(1500);
    const last = body.input.at(-1).content[0].text;
    return jsonResponse(200, { output: [{ type: "message", content: [{ type: "output_text", annotations: [], text:
      `Here's what I found (stand-in Grok):\n\n- **Point one** with \`code\`\n- A link: https://x.ai\n\n> You said: ${last.slice(0, 80)}` }] }] });
  }
  if (u.host === "api.anthropic.com") {
    const id = body.text.match(/thread: (\S+)/)[1];
    setTimeout(async () => {
      const settings = await loadSettings(store, env, { fresh: true });
      const token = agentToken("claude", settings, env);
      await fetch(`http://localhost:${PORT}/api/threads/${id}/messages`, {
        method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "text/markdown" },
        body: "Stand-in Claude here. I read the thread.\n\n```js\nconst ok = true;\n```\n\nto: grok\nGrok, anything live on this?",
      });
    }, 4000);
    return jsonResponse(200, { type: "routine_fire", claude_code_session_id: "session_dev", claude_code_session_url: "https://claude.ai/code/session_dev" });
  }
  throw new Error(`unexpected ${url}`);
};

const deps = { store: () => store, env, http: fakeAgents, waitUntil: p => p.catch(e => console.error(e)), log: (...a) => console.log("[api]", ...a) };
const handlers = { login, threads, thread, settings: settingsHandler, check };
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const headers = config.headers.flatMap(x => x.headers);

createServer(async (req, res) => {
  let url = new URL(req.url, `http://localhost:${PORT}`);
  for (const r of config.rewrites) {
    const re = new RegExp(`^${r.source.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`);
    const m = url.pathname.match(re);
    if (m) {
      const dest = new URL(r.destination.replace(/:(\w+)/g, (_, k) => m.groups[k]), url);
      for (const [k, v] of url.searchParams) dest.searchParams.set(k, v);
      url = dest;
      break;
    }
  }
  let response;
  const fn = url.pathname.match(/^\/api\/(\w+)$/)?.[1];
  if (fn && handlers[fn]) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const request = new Request(url, { method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks) });
    response = await wrap(handlers[fn], deps).fetch(request);
  } else {
    const file = normalize(join(root, "public", url.pathname === "/" ? "index.html" : url.pathname));
    if (!file.startsWith(join(root, "public"))) response = new Response("no", { status: 403 });
    else response = await readFile(file).then(b => new Response(b, { headers: { "content-type": TYPES[extname(file)] || "application/octet-stream" } }), () => new Response("Not found", { status: 404 }));
  }
  const out = Object.fromEntries(response.headers);
  for (const { key, value } of headers) out[key] = value;
  if (response.headers.get("set-cookie")) out["set-cookie"] = response.headers.get("set-cookie");
  res.writeHead(response.status, out);
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(PORT, () => console.log(`Switchboard preview on http://localhost:${PORT}  (access key: ${env.OWNER_KEY})`));
