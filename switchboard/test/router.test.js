import { test } from "node:test";
import assert from "node:assert/strict";
import { postMessage, createThread, routeMessage, InputError } from "../lib/router.js";
import { memStore, fakeHttp, jsonResponse, SETTINGS } from "./helpers.js";

const BASE = "https://switchboard.example.app";
const route = (store, threadId, message, http, settings = SETTINGS) => routeMessage({ store, threadId, message, settings, baseUrl: BASE, http });

async function agentRun(store, id, n, from = "grok") {
  for (let i = 0; i < n; i++) await store.addMessage(id, { from: i % 2 ? "claude" : from, text: `agent ${i}`, to: [] });
}

test("user → grok: Grok's reply is saved with its hop number and no Claude wake", async () => {
  const store = memStore();
  const { http, calls } = fakeHttp();
  const { meta, message } = await createThread({ store, from: "user", text: "What's trending?", chosen: ["grok"] });
  assert.equal(meta.title, "What's trending?");
  assert.deepEqual(message.to, ["grok"]);
  assert.deepEqual((await route(store, meta.id, message, http)).routed, ["grok"]);
  const t = await store.readThread(meta.id);
  assert.equal(t.messages[1].from, "grok");
  assert.equal(t.messages[1].text, "Grok here.");
  assert.equal(t.messages[1].hop, 1);
  assert.equal(calls.fire.length, 0);
});

test("grok hands off to claude: the routine fires with the thread pointer", async () => {
  const store = memStore();
  const { http, calls } = fakeHttp({ grok: () => "News found.\n\nto: claude\nPlease analyse." });
  const { meta, message } = await createThread({ store, from: "user", text: "find news then have claude analyse", chosen: ["grok"] });
  assert.deepEqual((await route(store, meta.id, message, http)).routed, ["grok", "claude"]);
  const t = await store.readThread(meta.id);
  assert.deepEqual(t.messages[1].to, ["claude"]);
  assert.equal(calls.fire[0].body.text, `Switchboard delivery for claude.\nthread: ${meta.id}\nmessage_from: grok\napi: ${BASE}/api/threads/${meta.id}`);
});

test("a message from Claude addressed to grok reaches Grok, labelled", async () => {
  const store = memStore();
  const { http, calls } = fakeHttp();
  const { meta, message: first } = await createThread({ store, from: "user", text: "analyse X", chosen: ["claude"] });
  await route(store, meta.id, first, http);
  assert.equal(calls.fire.length, 1);
  const reply = await postMessage({ store, threadId: meta.id, from: "claude", text: "Analysis done. Check sentiment on X?\nto: grok" });
  assert.deepEqual(reply.to, ["grok"]);
  assert.deepEqual((await route(store, meta.id, reply, http)).routed, ["grok"]);
  const last = calls.grok[0].body.input.at(-1).content[0].text;
  assert.match(last, /\[from claude\]\nAnalysis done/);
});

test("both agents at once: Claude woken once even if Grok also hands off to it", async () => {
  const store = memStore();
  const { http, calls } = fakeHttp({ grok: () => "x\nto: claude" });
  const { meta, message } = await createThread({ store, from: "user", text: "both", chosen: ["claude", "grok"] });
  assert.deepEqual((await route(store, meta.id, message, http)).routed, ["claude", "grok"]);
  assert.equal(calls.fire.length, 1);
});

test("loops stop at 6 agent messages in a row, with one pause note", async () => {
  const store = memStore();
  const { http, calls } = fakeHttp();
  const { meta } = await createThread({ store, from: "user", text: "start", chosen: [] });
  await agentRun(store, meta.id, 5);
  const m = await postMessage({ store, threadId: meta.id, from: "claude", text: "more\nto: grok" }); // 6th agent message
  assert.deepEqual((await route(store, meta.id, m, http)).routed, []);
  assert.equal(calls.grok.length, 0);
  const t = await store.readThread(meta.id);
  assert.match(t.messages.at(-1).text, /Paused after 6 agent messages/);
  assert.equal(t.messages.at(-1).from, "switchboard");
});

test("the cap applies mid-run: Grok's 6th message posts, its hand-off pauses", async () => {
  const store = memStore();
  const { http, calls } = fakeHttp({ grok: () => "last\nto: claude" });
  const { meta } = await createThread({ store, from: "user", text: "start", chosen: [] });
  await agentRun(store, meta.id, 4);
  const m = await postMessage({ store, threadId: meta.id, from: "claude", text: "ask\nto: grok" }); // 5th
  assert.deepEqual((await route(store, meta.id, m, http)).routed, ["grok"]);
  assert.equal(calls.fire.length, 0);
  const t = await store.readThread(meta.id);
  assert.equal(t.messages.at(-2).hop, 6);
  assert.match(t.messages.at(-1).text, /Paused/);
});

test("a user message resets the hop count", async () => {
  const store = memStore();
  const { http } = fakeHttp();
  const { meta } = await createThread({ store, from: "user", text: "start", chosen: [] });
  await agentRun(store, meta.id, 6);
  const m = await postMessage({ store, threadId: meta.id, from: "user", text: "continue", chosen: ["grok"] });
  assert.deepEqual((await route(store, meta.id, m, http)).routed, ["grok"]);
});

test("a paused thread routes nothing", async () => {
  const store = memStore();
  const { http, calls } = fakeHttp();
  const { meta, message } = await createThread({ store, from: "user", text: "hi", chosen: ["grok"] });
  await store.setHalted(meta.id, true);
  assert.deepEqual((await route(store, meta.id, message, http)).routed, []);
  assert.equal(calls.grok.length, 0);
});

test("agents that aren't connected get one clear note each", async () => {
  const store = memStore();
  const { http } = fakeHttp();
  const { meta, message } = await createThread({ store, from: "user", text: "hi", chosen: ["claude", "grok"] });
  await route(store, meta.id, message, http, { ...SETTINGS, xaiKey: "", claudeRoutineToken: "" });
  const notes = (await store.readThread(meta.id)).messages.filter(m => m.from === "switchboard");
  assert.deepEqual(notes.map(n => [n.about, n.text]), [
    ["claude", "Claude isn't connected yet (missing: Claude routine token). Add it in Settings."],
    ["grok", "Grok isn't connected yet (missing: xAI API key). Add it in Settings."],
  ]);
});

test("API errors become notes instead of crashing", async () => {
  const store = memStore();
  const { http } = fakeHttp({ grok: () => jsonResponse(401, { error: "Incorrect API key provided" }), fire: () => jsonResponse(403, { type: "error", error: { type: "permission_error", message: "no access" } }) });
  const { meta, message } = await createThread({ store, from: "user", text: "hi", chosen: ["grok", "claude"] });
  assert.deepEqual((await route(store, meta.id, message, http)).routed, []);
  const notes = (await store.readThread(meta.id)).messages.filter(m => m.from === "switchboard").map(n => n.text);
  assert.match(notes[0], /^Grok failed: POST api\.x\.ai\/v1\/responses → HTTP 401: Incorrect API key provided$/);
  assert.match(notes[1], /^Couldn't wake Claude: .*HTTP 403: no access$/);
});

test("input validation", async () => {
  const store = memStore();
  await assert.rejects(createThread({ store, from: "user", text: "  " }), InputError);
  await assert.rejects(postMessage({ store, threadId: "nope", from: "user", text: "hi" }), /No such thread/);
  const { meta } = await createThread({ store, from: "user", text: "to: grok\nreal question here", chosen: [] });
  assert.equal(meta.title, "real question here"); // the to: line isn't used as the title
  const md = await createThread({ store, from: "user", text: "## **Bold** plan", chosen: [] });
  assert.equal(md.meta.title, "Bold plan");
});
