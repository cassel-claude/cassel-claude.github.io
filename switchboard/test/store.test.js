import { test } from "node:test";
import assert from "node:assert/strict";
import { redisStore, redisFromEnv } from "../lib/store.js";
import { ConfigError } from "../lib/errors.js";
import { encrypt, decrypt, loadSettings, saveSettings, resetSettingsCache } from "../lib/settings.js";
import { memStore, fakeRedis, REDIS_ENV, ENV } from "./helpers.js";

test("threads: create, append in order, read since N, list newest first, delete", async () => {
  const store = memStore();
  const a = await store.createThread({ title: "A", by: "user" });
  const b = await store.createThread({ title: "B", by: "user" });
  await store.addMessage(a.id, { from: "user", text: "a1", to: [] });
  await store.addMessage(b.id, { from: "user", text: "b1", to: [] });
  await new Promise(r => setTimeout(r, 2));
  await store.addMessage(a.id, { from: "grok", text: "a2", to: [] });

  const full = await store.readThread(a.id);
  assert.equal(full.meta.title, "A");
  assert.deepEqual(full.messages.map(m => m.text), ["a1", "a2"]);
  assert.equal(full.total, 2);
  const since = await store.readThread(a.id, { since: 1 });
  assert.deepEqual(since.messages.map(m => m.text), ["a2"]);
  assert.equal(since.total, 2);
  assert.equal((await store.readThread(a.id, { since: 2 })).messages.length, 0);

  const list = await store.listThreads();
  assert.deepEqual(list.map(t => [t.title, t.lastFrom, t.preview]), [["A", "grok", "a2"], ["B", "user", "b1"]]);

  await store.setHalted(a.id, true);
  assert.equal((await store.readThread(a.id)).halted, true);
  await store.setHalted(a.id, false);
  assert.equal((await store.readThread(a.id)).halted, false);

  await store.deleteThread(a.id);
  assert.equal(await store.readThread(a.id), null);
  assert.deepEqual((await store.listThreads()).map(t => t.title), ["B"]);
});

test("bad thread ids never reach Redis", async () => {
  const store = memStore();
  const before = store.redis.calls.length;
  assert.equal(await store.readThread("../../etc"), null);
  assert.equal(await store.readThread("sb:settings"), null);
  assert.equal(store.redis.calls.length, before);
});

test("one poll is one HTTP round trip", async () => {
  const store = memStore();
  const t = await store.createThread({ title: "x", by: "user" });
  const before = store.redis.calls.length;
  await store.readThread(t.id, { since: 0 });
  assert.equal(store.redis.calls.length - before, 1);
});

test("Redis client: missing config, HTTP errors and command errors are explicit", async () => {
  assert.throws(() => redisFromEnv({}), ConfigError);
  const r = fakeRedis();
  const wrongToken = redisFromEnv({ ...REDIS_ENV, KV_REST_API_TOKEN: "nope" }, r.http);
  await assert.rejects(wrongToken.pipeline([["GET", "k"]]), /Redis HTTP 401: Unauthorized/);
  const ok = redisFromEnv({ UPSTASH_REDIS_REST_URL: "https://fake-redis.example.io/", UPSTASH_REDIS_REST_TOKEN: "redis-token" }, r.http);
  await assert.rejects(ok.pipeline([["NOPE"]]), /Redis NOPE: ERR unknown command/);
  assert.deepEqual(await ok.pipeline([["SET", "k", 5], ["GET", "k"]]), ["OK", "5"]); // numbers sent as strings
});

test("settings are encrypted at rest and need the same secret to read", async () => {
  resetSettingsCache();
  const store = memStore();
  await saveSettings(store, { xaiKey: "xai-SECRET-123", grokModel: "grok-4.6" }, ENV);
  const raw = store.redis.data.get("sb:settings");
  assert.ok(!raw.includes("xai-SECRET-123"));
  assert.equal(decrypt(JSON.parse(raw), ENV).xaiKey, "xai-SECRET-123");
  assert.throws(() => decrypt(JSON.parse(raw), { SWITCHBOARD_SECRET: "x".repeat(64) }));
  assert.throws(() => encrypt({}, { SWITCHBOARD_SECRET: "short" }), ConfigError);
});

test("settings: env fallbacks, empty string clears, cache refreshes on save", async () => {
  resetSettingsCache();
  const store = memStore();
  const env = { ...ENV, XAI_API_KEY: "xai-from-env", CLAUDE_ROUTINE_ID: "trig_ENV" };
  let s = await loadSettings(store, env);
  assert.equal(s.xaiKey, "xai-from-env");
  assert.equal(s.claudeRoutineId, "trig_ENV");
  assert.equal(s.agentEpoch, 0);
  s = await saveSettings(store, { xaiKey: "xai-saved" }, env);
  assert.equal(s.xaiKey, "xai-saved");
  assert.equal((await loadSettings(store, env)).xaiKey, "xai-saved");
  s = await saveSettings(store, { xaiKey: "" }, env);
  assert.equal(s.xaiKey, "xai-from-env");
  s = await saveSettings(store, { notAField: "x", agentEpoch: 3 }, env);
  assert.equal(s.notAField, undefined);
  assert.equal(s.agentEpoch, 3);
});
