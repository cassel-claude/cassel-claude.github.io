import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readAddressing, resolveTargets, trailingAgentCount, buildChat, textFromResponses, systemPrompt, fireClaude, callGrok, plainText,
} from "../lib/core.js";
import { fakeHttp, jsonResponse, SETTINGS } from "./helpers.js";

test("to: lines are read outside code, with @ stripped and all expanded", () => {
  assert.deepEqual(readAddressing("Hi\nto: grok, @claude.\n```\nto: nobody\n```").targets, ["grok", "claude"]);
  assert.deepEqual(readAddressing("to: all").targets, ["claude", "grok"]);
  assert.deepEqual(readAddressing("To: Grok").targets, ["grok"]);
  assert.deepEqual(readAddressing("Talk to: the hand").targets, []);
  assert.deepEqual(readAddressing("to: user"), { targets: [], explicit: true });
  assert.deepEqual(readAddressing("plain"), { targets: [], explicit: false });
});

test("targets: composer choice + to: lines; API user messages default to the last agent", () => {
  const history = [{ from: "user" }, { from: "grok" }, { from: "switchboard" }];
  assert.deepEqual(resolveTargets({ text: "hi", chosen: ["claude"], from: "user", history }), ["claude"]);
  assert.deepEqual(resolveTargets({ text: "hi\nto: grok", chosen: ["claude"], from: "user", history }), ["claude", "grok"]);
  assert.deepEqual(resolveTargets({ text: "a note", chosen: [], from: "user", history }), []); // composer: nobody picked = note
  assert.deepEqual(resolveTargets({ text: "follow-up", chosen: undefined, from: "user", history }), ["grok"]); // API: last agent
  assert.deepEqual(resolveTargets({ text: "thanks\nto: none", chosen: undefined, from: "user", history }), []);
  assert.deepEqual(resolveTargets({ text: "done", chosen: undefined, from: "claude", history }), []); // agents never default
  assert.deepEqual(resolveTargets({ text: "to: all", chosen: undefined, from: "claude", history }), ["grok"]); // never self
  assert.deepEqual(resolveTargets({ text: "x", chosen: ["nobody", "GROK"], from: "user", history }), ["grok"]);
});

test("hop count is agent messages since the last user message, ignoring relay notes", () => {
  assert.equal(trailingAgentCount([{ from: "user" }, { from: "grok" }, { from: "switchboard" }, { from: "claude" }]), 2);
  assert.equal(trailingAgentCount([{ from: "grok" }, { from: "user" }]), 0);
});

test("chat transcript labels senders and keeps the agent's own turns as assistant", () => {
  const chat = buildChat("grok", [
    { from: "user", text: "q1" }, { from: "grok", text: "a1" }, { from: "switchboard", text: "note" },
    { from: "claude", text: "c1" }, { from: "user", text: "q2" },
  ]);
  assert.deepEqual(chat.map(m => m.role), ["user", "assistant", "user"]);
  assert.equal(chat[0].content, "[from user]\nq1");
  assert.equal(chat[2].content, "[from claude]\nc1\n\n[from user]\nq2");
});

test("transcript drops the oldest middle messages first but keeps the opener", () => {
  const msgs = [{ from: "user", text: "OPENER" }, ...Array.from({ length: 50 }, (_, i) => ({ from: i % 2 ? "grok" : "user", text: `m${i} ` + "x".repeat(1000) }))];
  const all = buildChat("claude", msgs, 5000).map(m => m.content).join("\n");
  assert.ok(all.includes("OPENER") && all.includes("m49") && !all.includes("m0 "));
});

test("system prompt names the agent and the hand-off protocol", () => {
  const p = systemPrompt("grok");
  assert.match(p, /You are Grok/);
  assert.match(p, /- grok \(you\)/);
  assert.match(p, /to: claude/);
});

test("Responses output: text joined, uncited sources appended once", () => {
  const text = textFromResponses({ output: [
    { type: "reasoning" }, { type: "x_search_call", id: "x", status: "completed" },
    { type: "message", content: [{ type: "output_text", text: "Answer [1](https://a.com).", annotations: [
      { type: "url_citation", url: "https://a.com", title: "A" },
      { type: "url_citation", url: "https://b.com", title: "B" },
      { type: "url_citation", url: "https://b.com", title: "B" },
    ] }] },
  ] });
  assert.equal(text, "Answer [1](https://a.com).\n\nSources:\n- [B](https://b.com)");
});

test("callGrok sends the right request and rejects empty replies", async () => {
  const { http, calls } = fakeHttp({ grok: () => "hello" });
  assert.equal(await callGrok([{ from: "user", text: "hi" }], SETTINGS, http), "hello");
  const c = calls.grok[0];
  assert.equal(c.url, "https://api.x.ai/v1/responses");
  assert.equal(c.headers.authorization, "Bearer xai-test-key");
  assert.equal(c.body.model, "grok-4.7");
  assert.equal(c.body.store, false);
  assert.deepEqual(c.body.tools, [{ type: "web_search" }, { type: "x_search" }]);
  assert.equal(c.body.input[0].role, "system");
  assert.deepEqual(c.body.input[1], { role: "user", content: [{ type: "input_text", text: "[from user]\nhi" }] });
  await callGrok([{ from: "user", text: "hi" }], { ...SETTINGS, grokModel: "grok-4.6" }, http);
  assert.equal(calls.grok[1].body.model, "grok-4.6");
  const empty = fakeHttp({ grok: () => "" });
  await assert.rejects(callGrok([{ from: "user", text: "hi" }], SETTINGS, empty.http), /returned no text/);
});

test("fireClaude uses the documented request and retries only 429/503", async () => {
  const { http, calls } = fakeHttp();
  await fireClaude(SETTINGS, "payload", http);
  const f = calls.fire[0];
  assert.equal(f.url, "https://api.anthropic.com/v1/claude_code/routines/trig_TEST/fire");
  assert.equal(f.headers.authorization, "Bearer sk-ant-oat01-test");
  assert.equal(f.headers["anthropic-version"], "2023-06-01");
  assert.equal(f.headers["anthropic-beta"], "experimental-cc-routine-2026-04-01");
  assert.deepEqual(f.body, { text: "payload" });

  const noSleep = async () => {};
  const busy = fakeHttp({ fire: n => (n === 1 ? jsonResponse(429, { error: { message: "slow" } }, { "retry-after": "1" }) : null) });
  await fireClaude(SETTINGS, "p", busy.http, noSleep);
  assert.equal(busy.calls.fire.length, 2);
  const broken = fakeHttp({ fire: () => jsonResponse(500, { error: { message: "boom" } }) });
  await assert.rejects(fireClaude(SETTINGS, "p", broken.http, noSleep), /HTTP 500: boom/);
  assert.equal(broken.calls.fire.length, 1);
});

test("plainText flattens markdown for titles and previews", () => {
  assert.equal(plainText("Compare what people on X say about **fusion** today"), "Compare what people on X say about fusion today");
  assert.equal(plainText("## Plan\n- **one** with `code`\n- see [docs](https://x.ai)\n```js\nx()\n```"), "Plan one with code see docs x()");
  assert.equal(plainText("keep snake_case and 2*3*4"), "keep snake_case and 2*3*4");
  assert.equal(plainText("an *em* and _em_"), "an em and em");
});
