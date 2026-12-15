// Posting a message and waking the agents it addresses. Storage, settings and
// HTTP are passed in, so this runs the same in tests and on Vercel.
import {
  AGENTS, NAMES, MAX_HOPS, MAX_MESSAGE_CHARS, resolveTargets, readAddressing, trailingAgentCount,
  callGrok, fireClaude, missingFor, plainText,
} from "./core.js";

import { InputError } from "./errors.js";

export { InputError };

// Saves a message from `from` (user or an agent) and returns it with the
// agents it addresses in `to`. Routing happens separately (routeMessage).
export async function postMessage({ store, threadId, from, text, chosen }) {
  text = String(text ?? "").trim();
  if (!text) throw new InputError("Message is empty.");
  if (text.length > MAX_MESSAGE_CHARS) throw new InputError(`Message is over ${MAX_MESSAGE_CHARS} characters.`);
  const thread = await store.readThread(threadId);
  if (!thread) throw new InputError("No such thread.");
  const to = resolveTargets({ text, chosen, from, history: thread.messages });
  return store.addMessage(threadId, { from, text, to });
}

export async function createThread({ store, from, title, text, chosen }) {
  text = String(text ?? "").trim();
  if (!text) throw new InputError("Message is empty.");
  const firstLine = text.split("\n").map(plainText).find(l => l && !/^to\s*:/i.test(l)) || "New conversation";
  const meta = await store.createThread({ title: plainText(title).slice(0, 120) || firstLine.slice(0, 80), by: from });
  const message = await postMessage({ store, threadId: meta.id, from, text, chosen });
  return { meta, message };
}

export async function routeMessage({ store, threadId, message, settings, baseUrl, http = globalThis.fetch, sleep, log = () => {} }) {
  const routed = [];
  if (!message.to?.length) return { routed };
  const thread = await store.readThread(threadId);
  if (!thread) return { routed };
  if (thread.halted) {
    log(`thread ${threadId} is paused; not routing`);
    return { routed };
  }
  const at = thread.messages.findIndex(m => m.id === message.id);
  const messages = at >= 0 ? thread.messages.slice(0, at + 1) : [...thread.messages, message];
  let hops = trailingAgentCount(messages);
  const queue = message.to.map(to => ({ to, from: message.from }));
  const woken = new Set();
  const notes = new Set();
  const note = async (text, about) => {
    if (notes.has(text)) return;
    notes.add(text);
    messages.push(await store.addMessage(threadId, { from: "switchboard", text, to: [], about }));
  };

  while (queue.length) {
    const job = queue.shift();
    const agent = AGENTS[job.to];
    const missing = missingFor(job.to, settings);
    if (missing.length) {
      await note(`${agent.display} isn't connected yet (missing: ${missing.join(", ")}). Add it in Settings.`, job.to);
      continue;
    }
    if (hops >= MAX_HOPS) {
      await note(`Paused after ${MAX_HOPS} agent messages in a row. Reply to continue.`, "all");
      break;
    }

    if (job.to === "claude") {
      if (woken.has("claude")) continue; // one wake-up per run: the session reads the whole thread
      try {
        const res = await fireClaude(settings, [
          "Switchboard delivery for claude.",
          `thread: ${threadId}`,
          `message_from: ${job.from}`,
          `api: ${baseUrl}/api/threads/${threadId}`,
        ].join("\n"), http, sleep);
        woken.add("claude");
        routed.push("claude");
        log(`woke claude: ${res?.claude_code_session_url || "(no session URL)"}`);
      } catch (e) {
        await note(`Couldn't wake Claude: ${e.message}`, "claude");
      }
      continue;
    }

    // Grok answers synchronously: save its reply, then follow its own `to:` line.
    let reply;
    try {
      reply = await callGrok(messages, settings, http);
    } catch (e) {
      await note(`Grok failed: ${e.message}`, "grok");
      continue;
    }
    hops++;
    const to = readAddressing(reply).targets.filter(n => n !== job.to);
    const saved = await store.addMessage(threadId, { from: job.to, text: reply, to, hop: hops });
    messages.push(saved);
    routed.push(job.to);
    log(`${job.to} replied (${reply.length} chars)`);
    for (const next of to) queue.push({ to: next, from: job.to });
  }
  return { routed };
}

export { NAMES };
