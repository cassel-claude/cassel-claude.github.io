// HTTP handlers. Each takes (request, deps) so tests can pass a fake store and
// fake outbound fetch; api/*.js wires in the real ones.
import { NAMES, AGENTS, listGrokModels, missingFor } from "./core.js";
import { postMessage, createThread, routeMessage } from "./router.js";
import { InputError, ConfigError } from "./errors.js";
import { loadSettings, saveSettings, secret } from "./settings.js";
import { whoIs, checkLogin, sessionCookie, clearCookie, agentToken, hashPassphrase } from "./auth.js";

export const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

async function readBody(request) {
  const raw = await request.text();
  if (raw.length > 200_000) throw new InputError("Request body is too large.");
  if ((request.headers.get("content-type") || "").includes("application/json")) {
    try { return JSON.parse(raw || "{}"); } catch { throw new InputError("Invalid JSON."); }
  }
  return { text: raw }; // text/plain or markdown: the whole body is the message
}

export function appUrl(request, env) {
  return env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : new URL(request.url).origin;
}

// Reads use cached settings (≤30 s old); writes read them fresh, so a key saved
// a moment ago is used by the very next message.
async function ctx(request, deps) {
  secret(deps.env); // fail with a setup message, not later at sign-in
  const store = deps.store();
  const settings = await loadSettings(store, deps.env, { fresh: request.method !== "GET" });
  return { store, settings, who: whoIs(request, settings, deps.env) };
}

const unauthorized = () => json(401, { error: "Not signed in." });
const notAllowed = () => json(405, { error: "Method not allowed." });

function route(deps, request, store, settings, threadId, message) {
  deps.waitUntil(
    routeMessage({ store, threadId, message, settings, baseUrl: appUrl(request, deps.env), http: deps.http, log: deps.log })
      .catch(e => deps.log(`routing failed: ${e.stack || e.message}`)),
  );
}

export function wrap(handler, deps) {
  return {
    async fetch(request) {
      try {
        return await handler(request, deps);
      } catch (e) {
        if (e instanceof InputError) return json(400, { error: e.message });
        if (e instanceof ConfigError) return json(503, { error: e.message, setup: true });
        deps.log(e.stack || String(e));
        return json(500, { error: "Server error." });
      }
    },
  };
}

// Sign-in attempts allowed per 15-minute window, from everyone together. Being
// global means spreading guesses over many IP addresses doesn't help. While
// locked, devices that are already signed in keep working.
export const SIGNIN_WINDOW_MS = 15 * 60_000;
export const SIGNIN_LIMIT = 10;

/* POST /api/login {key}  ·  DELETE /api/login  ·  GET /api/login → {signedIn} */
export async function login(request, deps) {
  const { store, settings, who } = await ctx(request, deps);
  if (request.method === "GET") return json(200, { signedIn: who?.role === "owner" });
  if (request.method === "DELETE") return json(200, { ok: true }, { "set-cookie": clearCookie() });
  if (request.method !== "POST") return notAllowed();
  const now = (deps.now || Date.now)();
  const window = Math.floor(now / SIGNIN_WINDOW_MS);
  if ((await store.countSignIn(window, SIGNIN_WINDOW_MS / 1000 + 60)) > SIGNIN_LIMIT) {
    const minutes = Math.ceil(((window + 1) * SIGNIN_WINDOW_MS - now) / 60_000);
    return json(429, { error: `Too many wrong attempts. Sign-in is locked for ${minutes} more minute${minutes === 1 ? "" : "s"}.` },
      { "retry-after": String(minutes * 60) });
  }
  const { key } = await readBody(request);
  if (!checkLogin(String(key || ""), settings, deps.env)) {
    await (deps.pause || (ms => new Promise(r => setTimeout(r, ms))))(400); // slow down guessing
    return json(401, { error: settings.ownerHash ? "Wrong passphrase." : "Wrong access key." });
  }
  await store.uncountSignIn(window);
  return json(200, { ok: true }, { "set-cookie": sessionCookie(settings, deps.env) });
}

/* GET /api/threads → list  ·  POST /api/threads {title?, text, to?} → new thread */
export async function threads(request, deps) {
  const { store, settings, who } = await ctx(request, deps);
  if (!who) return unauthorized();
  if (request.method === "GET") return json(200, { threads: await store.listThreads() });
  if (request.method !== "POST") return notAllowed();
  const body = await readBody(request);
  const { meta, message } = await createThread({
    store, from: who.name, title: body.title, text: body.text, chosen: Array.isArray(body.to) ? body.to : undefined,
  });
  route(deps, request, store, settings, meta.id, message);
  return json(201, { thread: meta, message });
}

/* GET /api/threads/:id[?since=N]  ·  POST /api/threads/:id[/messages] {text, to?}  ·  PATCH {halted}  ·  DELETE */
export async function thread(request, deps) {
  const { store, settings, who } = await ctx(request, deps);
  if (!who) return unauthorized();
  const url = new URL(request.url);
  const id = url.searchParams.get("id") || "";
  if (request.method === "GET") {
    const t = await store.readThread(id, { since: url.searchParams.get("since") || 0 });
    if (!t) return json(404, { error: "No such thread." });
    return json(200, { thread: { ...t.meta, halted: t.halted }, messages: t.messages, total: t.total });
  }
  if (request.method === "POST") {
    const body = await readBody(request);
    const message = await postMessage({ store, threadId: id, from: who.name, text: body.text, chosen: Array.isArray(body.to) ? body.to : undefined });
    route(deps, request, store, settings, id, message);
    return json(201, { message });
  }
  if (request.method === "PATCH") {
    if (who.role !== "owner") return json(403, { error: "Only the owner can pause or resume a thread." });
    const body = await readBody(request);
    if (!(await store.readThread(id))) return json(404, { error: "No such thread." });
    await store.setHalted(id, Boolean(body.halted));
    return json(200, { ok: true, halted: Boolean(body.halted) });
  }
  if (request.method === "DELETE") {
    if (who.role !== "owner") return json(403, { error: "Only the owner can delete a thread." });
    if (!(await store.readThread(id))) return json(404, { error: "No such thread." });
    await store.deleteThread(id);
    return json(200, { ok: true });
  }
  return notAllowed();
}

/* GET /api/settings → status  ·  POST /api/settings {xaiKey?, grokModel?, claudeRoutineId?, claudeRoutineToken?, newPassphrase?, rotateAgentTokens?} */
export async function settingsHandler(request, deps) {
  const { store, settings, who } = await ctx(request, deps);
  if (who?.role !== "owner") return unauthorized();
  const view = s => ({
    appUrl: appUrl(request, deps.env),
    xaiKey: s.xaiKey ? `set (…${s.xaiKey.slice(-4)})` : "",
    grokModel: s.grokModel || "",
    grokDefaultModel: AGENTS.grok.model,
    claudeRoutineId: s.claudeRoutineId || "",
    claudeRoutineToken: s.claudeRoutineToken ? "set" : "",
    passphraseSet: Boolean(s.ownerHash),
    claudeAppToken: agentToken("claude", s, deps.env),
  });
  if (request.method === "GET") return json(200, view(settings));
  if (request.method !== "POST") return notAllowed();
  const body = await readBody(request);
  const patch = {};
  for (const k of ["xaiKey", "grokModel", "claudeRoutineId", "claudeRoutineToken"]) {
    if (typeof body[k] === "string") patch[k] = body[k].trim();
  }
  if (patch.claudeRoutineId && !/^trig_[A-Za-z0-9]+$/.test(patch.claudeRoutineId)) throw new InputError("A routine ID looks like trig_…");
  let headers = {};
  if (typeof body.newPassphrase === "string") {
    if (body.newPassphrase.length < 10) throw new InputError("Use a passphrase of at least 10 characters.");
    patch.ownerHash = hashPassphrase(body.newPassphrase);
    patch.ownerEpoch = (settings.ownerEpoch || 0) + 1; // signs out every other device
  }
  if (body.rotateAgentTokens) patch.agentEpoch = (settings.agentEpoch || 0) + 1;
  const next = await saveSettings(store, patch, deps.env);
  if (patch.ownerHash) headers = { "set-cookie": sessionCookie(next, deps.env) };
  return json(200, view(next), headers);
}

/* GET /api/check → per-agent status, without waking Claude */
export async function check(request, deps) {
  const { settings, who } = await ctx(request, deps);
  if (!who) return unauthorized();
  const results = [];
  for (const name of NAMES) {
    const missing = missingFor(name, settings);
    if (missing.length) { results.push({ agent: name, ok: false, detail: `Missing: ${missing.join(", ")}` }); continue; }
    if (name === "claude") { results.push({ agent: name, ok: true, detail: "Routine ID and token are saved (not fired: that would start a session)." }); continue; }
    try {
      const ids = await listGrokModels(settings, deps.http);
      const model = settings.grokModel || AGENTS.grok.model;
      results.push(ids.includes(model)
        ? { agent: name, ok: true, detail: `API key works; model ${model} is available.` }
        : { agent: name, ok: true, warn: true, detail: `API key works, but ${model} isn't in your model list (it may be an alias). Available: ${ids.join(", ")}` });
    } catch (e) {
      results.push({ agent: name, ok: false, detail: e.message });
    }
  }
  return json(200, { results });
}
