import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { wrap, login, threads, thread, settingsHandler, check } from "../lib/app.js";
import { resetSettingsCache } from "../lib/settings.js";
import { ConfigError } from "../lib/errors.js";
import { memStore, fakeHttp, ENV } from "./helpers.js";

const BASE = "https://switchboard.example.app";

function setup({ env = {}, http } = {}) {
  const store = memStore();
  const fake = http || fakeHttp();
  const pending = [];
  const logs = [];
  const deps = {
    store: () => store,
    env: { ...ENV, ...env },
    http: fake.http,
    waitUntil: p => pending.push(p),
    log: (...a) => logs.push(a.join(" ")),
  };
  const h = {
    login: wrap(login, deps), threads: wrap(threads, deps), thread: wrap(thread, deps),
    settings: wrap(settingsHandler, deps), check: wrap(check, deps),
  };
  const settle = async () => { while (pending.length) await pending.shift(); };
  return { store, deps, h, calls: fake.calls, settle, logs };
}

function req(path, { method = "GET", body, cookie, token, csrf = true, type } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (cookie && csrf && method !== "GET") headers["x-switchboard"] = "1";
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = type || "application/json";
  return new Request(BASE + path, { method, headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
}

const cookieFrom = res => res.headers.get("set-cookie").split(";")[0];
const call = async (handler, r) => { const res = await handler.fetch(r); return { status: res.status, body: await res.json(), res }; };

async function signIn(h, key = ENV.OWNER_KEY) {
  const r = await call(h.login, req("/api/login", { method: "POST", body: { key } }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return cookieFrom(r.res);
}

beforeEach(() => resetSettingsCache());

test("everything needs sign-in; the one-time access key signs in", async () => {
  const { h } = setup();
  assert.equal((await call(h.threads, req("/api/threads"))).status, 401);
  assert.equal((await call(h.settings, req("/api/settings"))).status, 401);
  assert.equal((await call(h.check, req("/api/check"))).status, 401);
  assert.deepEqual((await call(h.login, req("/api/login"))).body, { signedIn: false });
  const bad = await call(h.login, req("/api/login", { method: "POST", body: { key: "guess" } }));
  assert.equal(bad.status, 401);
  assert.equal(bad.body.error, "Wrong access key.");
  const cookie = await signIn(h);
  assert.match(cookie, /^sb_owner=\d+\.[\w-]+$/);
  assert.deepEqual((await call(h.login, req("/api/login", { cookie }))).body, { signedIn: true });
});

test("sign-in locks after 10 attempts in a window; correct sign-ins don't count", async () => {
  const { h, deps } = setup();
  deps.pause = async () => {};
  deps.now = () => 1_800_000_000_000 + 5 * 60_000; // 5 minutes into a window
  await signIn(h);
  await signIn(h);
  for (let i = 0; i < 10; i++) {
    assert.equal((await call(h.login, req("/api/login", { method: "POST", body: { key: `guess-${i}` } }))).status, 401);
  }
  const locked = await call(h.login, req("/api/login", { method: "POST", body: { key: ENV.OWNER_KEY } }));
  assert.equal(locked.status, 429);
  assert.match(locked.body.error, /^Too many wrong attempts\. Sign-in is locked for \d+ more minutes?\.$/);
  assert.equal(locked.body.error, "Too many wrong attempts. Sign-in is locked for 10 more minutes.");
  assert.equal(locked.res.headers.get("retry-after"), "600");
  deps.now = () => 1_800_000_000_000 + 15 * 60_000; // next window: unlocked
  assert.equal((await call(h.login, req("/api/login", { method: "POST", body: { key: ENV.OWNER_KEY } }))).status, 200);
});

test("a session made before the lock keeps working while sign-in is locked", async () => {
  const { h, deps } = setup();
  deps.pause = async () => {};
  deps.now = () => 1_800_000_000_000;
  const cookie = await signIn(h);
  for (let i = 0; i < 11; i++) await call(h.login, req("/api/login", { method: "POST", body: { key: "nope" } }));
  assert.equal((await call(h.login, req("/api/login", { method: "POST", body: { key: ENV.OWNER_KEY } }))).status, 429);
  assert.equal((await call(h.threads, req("/api/threads", { cookie }))).status, 200);
});

test("the session cookie is HttpOnly, Secure, SameSite=Strict", async () => {
  const { h } = setup();
  const r = await h.login.fetch(req("/api/login", { method: "POST", body: { key: ENV.OWNER_KEY } }));
  const c = r.headers.get("set-cookie");
  for (const flag of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) assert.ok(c.includes(flag), flag);
});

test("cookie writes without the x-switchboard header are refused (CSRF)", async () => {
  const { h } = setup();
  const cookie = await signIn(h);
  const r = await call(h.threads, req("/api/threads", { method: "POST", body: { text: "hi", to: [] }, cookie, csrf: false }));
  assert.equal(r.status, 401);
});

test("owner → Grok round trip, then incremental polling with since", async () => {
  const { h, settle, calls } = setup();
  const cookie = await signIn(h);
  await call(h.settings, req("/api/settings", { method: "POST", body: { xaiKey: "xai-k" }, cookie }));
  const created = await call(h.threads, req("/api/threads", { method: "POST", body: { text: "What's new on X?", to: ["grok"] }, cookie }));
  assert.equal(created.status, 201);
  assert.deepEqual(created.body.message.to, ["grok"]);
  await settle();
  assert.equal(calls.grok.length, 1);
  const id = created.body.thread.id;
  const full = await call(h.thread, req(`/api/thread?id=${id}`, { cookie }));
  assert.deepEqual(full.body.messages.map(m => m.from), ["user", "grok"]);
  assert.equal(full.body.total, 2);
  assert.equal(full.body.thread.title, "What's new on X?");
  const poll = await call(h.thread, req(`/api/thread?id=${id}&since=2`, { cookie }));
  assert.deepEqual(poll.body.messages, []);
  assert.equal(poll.body.total, 2);
  const list = await call(h.threads, req("/api/threads", { cookie }));
  assert.equal(list.body.threads[0].lastFrom, "grok");
});

test("Claude's agent token: read, post markdown, hand off to Grok; no owner powers", async () => {
  const { h, settle, calls } = setup();
  const cookie = await signIn(h);
  const s = await call(h.settings, req("/api/settings", { method: "POST", body: { xaiKey: "xai-k", claudeRoutineId: "trig_ABC", claudeRoutineToken: "sk-ant-oat01-x" }, cookie }));
  const token = s.body.claudeAppToken;
  assert.match(token, /^sbk_claude_[\w-]{40}$/);

  const created = await call(h.threads, req("/api/threads", { method: "POST", body: { text: "Plan this", to: ["claude"] }, cookie }));
  await settle();
  assert.equal(calls.fire.length, 1);
  const id = created.body.thread.id;
  assert.match(calls.fire[0].body.text, new RegExp(`api: ${BASE}/api/threads/${id}$`));

  const read = await call(h.thread, req(`/api/thread?id=${id}`, { token }));
  assert.equal(read.status, 200);
  const posted = await call(h.thread, req(`/api/thread?id=${id}`, { method: "POST", token, type: "text/markdown", body: "Here's the plan.\n\nto: grok\nAny live data on this?" }));
  assert.equal(posted.status, 201);
  assert.equal(posted.body.message.from, "claude");
  assert.deepEqual(posted.body.message.to, ["grok"]);
  await settle();
  assert.equal(calls.grok.length, 1);
  assert.match(calls.grok[0].body.input.at(-1).content[0].text, /\[from claude\]\nHere's the plan/);

  assert.equal((await call(h.thread, req(`/api/thread?id=${id}`, { method: "PATCH", token, body: { halted: true } }))).status, 403);
  assert.equal((await call(h.thread, req(`/api/thread?id=${id}`, { method: "DELETE", token }))).status, 403);
  assert.equal((await call(h.settings, req("/api/settings", { token }))).status, 401);
  assert.equal((await call(h.thread, req(`/api/thread?id=${id}`, { token: token.slice(0, -1) + "x" }))).status, 401);
  assert.equal((await call(h.thread, req(`/api/thread?id=${id}`, { token: token.replace("claude", "grok") }))).status, 401);
});

test("settings view never returns secrets; bad routine IDs are rejected", async () => {
  const { h } = setup();
  const cookie = await signIn(h);
  const r = await call(h.settings, req("/api/settings", { method: "POST", body: { xaiKey: " xai-abcdef1234 ", claudeRoutineToken: "sk-ant-oat01-secret" }, cookie }));
  assert.equal(r.body.xaiKey, "set (…1234)");
  assert.equal(r.body.claudeRoutineToken, "set");
  assert.equal(r.body.appUrl, `https://${ENV.VERCEL_PROJECT_PRODUCTION_URL}`);
  assert.ok(!JSON.stringify(r.body).includes("sk-ant-oat01-secret"));
  const bad = await call(h.settings, req("/api/settings", { method: "POST", body: { claudeRoutineId: "https://evil" }, cookie }));
  assert.equal(bad.status, 400);
});

test("setting a passphrase retires the access key and signs out other devices", async () => {
  const { h } = setup();
  const oldCookie = await signIn(h);
  const short = await call(h.settings, req("/api/settings", { method: "POST", body: { newPassphrase: "short" }, cookie: oldCookie }));
  assert.equal(short.status, 400);
  const r = await call(h.settings, req("/api/settings", { method: "POST", body: { newPassphrase: "correct horse battery" }, cookie: oldCookie }));
  assert.equal(r.status, 200);
  assert.equal(r.body.passphraseSet, true);
  const newCookie = cookieFrom(r.res);
  assert.equal((await call(h.settings, req("/api/settings", { cookie: oldCookie }))).status, 401);
  assert.equal((await call(h.settings, req("/api/settings", { cookie: newCookie }))).status, 200);
  const viaKey = await call(h.login, req("/api/login", { method: "POST", body: { key: ENV.OWNER_KEY } }));
  assert.equal(viaKey.status, 401);
  assert.equal(viaKey.body.error, "Wrong passphrase.");
  await signIn(h, "correct horse battery");
});

test("rotating agent tokens invalidates the old one", async () => {
  const { h, store } = setup();
  const cookie = await signIn(h);
  const before = (await call(h.settings, req("/api/settings", { cookie }))).body.claudeAppToken;
  const t = await store.createThread({ title: "x", by: "user" });
  assert.equal((await call(h.thread, req(`/api/thread?id=${t.id}`, { token: before }))).status, 200);
  const after = (await call(h.settings, req("/api/settings", { method: "POST", body: { rotateAgentTokens: true }, cookie }))).body.claudeAppToken;
  assert.notEqual(after, before);
  assert.equal((await call(h.thread, req(`/api/thread?id=${t.id}`, { token: before }))).status, 401);
  assert.equal((await call(h.thread, req(`/api/thread?id=${t.id}`, { token: after }))).status, 200);
});

test("pause stops routing; delete removes the thread", async () => {
  const { h, settle, calls } = setup();
  const cookie = await signIn(h);
  await call(h.settings, req("/api/settings", { method: "POST", body: { xaiKey: "xai-k" }, cookie }));
  const { body: { thread: t } } = await call(h.threads, req("/api/threads", { method: "POST", body: { text: "note to self", to: [] }, cookie }));
  assert.equal((await call(h.thread, req(`/api/thread?id=${t.id}`, { method: "PATCH", body: { halted: true }, cookie }))).body.halted, true);
  await call(h.thread, req(`/api/thread?id=${t.id}`, { method: "POST", body: { text: "hi", to: ["grok"] }, cookie }));
  await settle();
  assert.equal(calls.grok.length, 0);
  assert.equal((await call(h.thread, req(`/api/thread?id=${t.id}`, { cookie }))).body.thread.halted, true);
  assert.equal((await call(h.thread, req(`/api/thread?id=${t.id}`, { method: "DELETE", cookie }))).status, 200);
  assert.equal((await call(h.thread, req(`/api/thread?id=${t.id}`, { cookie }))).status, 404);
});

test("bad input is a 400, not a 500", async () => {
  const { h } = setup();
  const cookie = await signIn(h);
  assert.equal((await call(h.threads, req("/api/threads", { method: "POST", body: { text: "   " }, cookie }))).status, 400);
  assert.equal((await call(h.threads, req("/api/threads", { method: "POST", body: "{not json", cookie }))).status, 400);
  assert.equal((await call(h.thread, req("/api/thread?id=zzzzzzzzzz", { method: "POST", body: { text: "hi" }, cookie }))).status, 400);
  assert.equal((await call(h.threads, req("/api/threads", { method: "POST", body: { text: "x".repeat(200_001) }, cookie }))).status, 400);
  assert.equal((await call(h.threads, req("/api/threads", { method: "PUT", body: {}, cookie }))).status, 405);
});

test("missing setup is a 503 that says what to do", async () => {
  const noSecret = setup({ env: { SWITCHBOARD_SECRET: "" } });
  const r = await call(noSecret.h.login, req("/api/login"));
  assert.equal(r.status, 503);
  assert.match(r.body.error, /SWITCHBOARD_SECRET/);
  const noDb = setup();
  noDb.deps.store = () => { throw new ConfigError("No database is connected yet."); };
  const r2 = await call(noDb.h.login, req("/api/login"));
  assert.equal(r2.status, 503);
  assert.equal(r2.body.setup, true);
});

test("check reports each agent without waking Claude", async () => {
  const { h, calls } = setup();
  const cookie = await signIn(h);
  let r = await call(h.check, req("/api/check", { cookie }));
  assert.deepEqual(r.body.results.map(x => [x.agent, x.ok]), [["claude", false], ["grok", false]]);
  await call(h.settings, req("/api/settings", { method: "POST", body: { xaiKey: "xai-k", claudeRoutineId: "trig_A", claudeRoutineToken: "sk-ant-oat01-x" }, cookie }));
  r = await call(h.check, req("/api/check", { cookie }));
  assert.deepEqual(r.body.results.map(x => [x.agent, x.ok]), [["claude", true], ["grok", true]]);
  assert.match(r.body.results[1].detail, /grok-4\.7 is available/);
  assert.equal(calls.fire.length, 0);
});
