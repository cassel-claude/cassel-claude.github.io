// Switchboard client: sign-in, thread list, conversation, settings.
// Plain DOM, no build step. Text from the server goes in as text nodes, except
// message bodies, which go through the escaping markdown renderer in md.js.
import { renderMarkdown } from "./md.js";

const AGENTS = [{ id: "grok", name: "Grok" }, { id: "claude", name: "Claude" }];
const NAME = { user: "You", grok: "Grok", claude: "Claude", switchboard: "Switchboard" };
const SLOW_AFTER = { grok: 5 * 60e3, claude: 25 * 60e3 }; // stop showing "replying…" after this
const $app = document.getElementById("app");

/* ---------------- tiny DOM helper ---------------- */
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v; // only ever renderMarkdown() output
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
const show = (...nodes) => $app.replaceChildren(...nodes);

function toast(text) {
  const t = h("div", { class: "toast", role: "status" }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}

function ago(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso)) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
const clock = iso => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/* ---------------- API ---------------- */
class Handled extends Error {}

async function api(path, { method = "GET", body } = {}) {
  const headers = {};
  if (method !== "GET") headers["x-switchboard"] = "1"; // the server refuses cookie writes without it
  if (body !== undefined) headers["content-type"] = "application/json";
  let r;
  try {
    r = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: "same-origin", cache: "no-store" });
  } catch {
    throw new Error("Can't reach the switchboard. Check your connection.");
  }
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== "/api/login") { loginView(); throw new Handled(); }
  if (r.status === 503 && data.setup) { setupView(data.error); throw new Handled(); }
  if (!r.ok) throw new Error(data.error || `Request failed (HTTP ${r.status}).`);
  return data;
}

/* ---------------- polling ---------------- */
// One timer for the whole app. Each screen gets a number; a request that
// finishes after you've left its screen can't schedule anything.
const poll = { timer: null, fn: null, screen: 0 };
function stopPolling() { clearTimeout(poll.timer); poll.timer = null; poll.fn = null; poll.screen++; }
function scheduler() {
  const mine = poll.screen;
  return (fn, ms) => { if (mine === poll.screen) schedule(fn, ms); };
}
function schedule(fn, ms) {
  clearTimeout(poll.timer);
  poll.fn = fn;
  if (document.visibilityState === "visible" && ms) poll.timer = setTimeout(fn, ms);
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && poll.fn) poll.fn();
  else clearTimeout(poll.timer);
});

/* ---------------- routing ---------------- */
function route() {
  stopPolling();
  const hash = location.hash.replace(/^#\/?/, "");
  if (hash === "settings") return settingsView();
  if (hash === "new") return threadView(null);
  const m = hash.match(/^t\/([a-z0-9]{8,32})$/);
  if (m) return threadView(m[1]);
  return listView();
}
window.addEventListener("hashchange", route);
const go = path => { if (location.hash === `#/${path}`) route(); else location.hash = `/${path}`; };

const fail = (target, e) => { if (!(e instanceof Handled)) target.replaceChildren(h("p", { class: "error" }, e.message)); };

/* ---------------- sign-in & setup ---------------- */
function loginView() {
  stopPolling();
  const err = h("p", { class: "error", hidden: true });
  const input = h("input", { class: "input", type: "password", autocomplete: "current-password", id: "key", required: true, autofocus: true });
  const btn = h("button", { class: "btn primary", type: "submit" }, "Sign in");
  const form = h("form", { class: "center", onsubmit: async e => {
    e.preventDefault();
    btn.disabled = true;
    err.hidden = true;
    try {
      await api("/api/login", { method: "POST", body: { key: input.value } });
      input.value = "";
      route();
    } catch (x) {
      if (x instanceof Handled) return;
      err.textContent = x.message;
      err.hidden = false;
      btn.disabled = false;
    }
  } },
    h("h1", {}, "Switchboard"),
    h("p", {}, "Where you, Claude and Grok talk, and where they can wake each other up."),
    h("div", { class: "field" }, h("label", { for: "key" }, "Access key or passphrase"), input),
    err, btn,
  );
  show(h("div", { class: "screen" }, form));
  input.focus();
}

function setupView(message) {
  stopPolling();
  show(h("div", { class: "screen" }, h("div", { class: "center" },
    h("h1", {}, "Almost there"),
    h("p", {}, message),
    h("button", { class: "btn primary", onclick: () => boot() }, "Try again"),
  )));
}

/* ---------------- thread list ---------------- */
async function listView() {
  const schedule = scheduler();
  const body = h("div", { class: "scroll pad-bottom" }, h("p", { class: "empty" }, "Loading…"));
  show(h("div", { class: "screen" },
    h("header", { class: "bar" },
      h("h1", {}, "Switchboard"),
      h("button", { class: "icon-btn", "aria-label": "Settings", title: "Settings", onclick: () => go("settings") }, "⚙"),
    ),
    body,
    h("button", { class: "btn primary fab", onclick: () => go("new") }, "＋ New"),
  ));
  const refresh = async () => {
    try {
      const { threads } = await api("/api/threads");
      body.replaceChildren(threads.length
        ? h("ul", { class: "list" }, threads.map(t => h("li", {}, h("a", { href: `#/t/${t.id}` },
            h("div", { class: "title" }, t.title || "Untitled"),
            h("div", { class: "meta" }, h("span", {}, NAME[t.lastFrom] || t.lastFrom || ""), h("span", {}, t.at ? ago(t.at) : "")),
            h("div", { class: "preview" }, t.preview || ""),
          ))))
        : h("div", { class: "empty" }, h("p", {}, "No conversations yet."), h("p", {}, "Tap ＋ New, pick Grok, Claude or both, and ask something.")));
      schedule(refresh, 20_000);
    } catch (e) {
      fail(body, e);
      if (!(e instanceof Handled)) schedule(refresh, 30_000);
    }
  };
  refresh();
}

/* ---------------- conversation ---------------- */
// For each agent: is it still expected to answer? It is if a message addressed
// to it is newer than its last reply and any relay note about it.
function pendingAgents(messages) {
  const out = [];
  for (const { id } of AGENTS) {
    let asked = -1;
    let answered = -1;
    messages.forEach((m, i) => {
      if ((m.to || []).includes(id)) asked = i;
      if (m.from === id || (m.from === "switchboard" && (m.about === id || m.about === "all"))) answered = i;
    });
    if (asked > answered) out.push({ id, since: messages[asked].at });
  }
  return out;
}

function messageNode(m) {
  const kind = m.from === "switchboard" ? "note" : m.from;
  const who = h("div", { class: "who" },
    h("b", {}, NAME[m.from] || m.from),
    h("span", { title: new Date(m.at).toLocaleString() }, clock(m.at)),
    (m.to || []).length ? h("span", { class: "tag" }, `→ ${m.to.map(n => NAME[n] || n).join(", ")}`) : null,
  );
  return h("div", { class: `msg ${kind}`, "data-id": m.id },
    kind === "note" ? null : who,
    h("div", { class: "bubble", html: renderMarkdown(m.text) }),
  );
}

function rememberRecipients(to) {
  try { localStorage.setItem("sb.to", JSON.stringify(to)); } catch {}
}
function lastRecipients() {
  try { const v = JSON.parse(localStorage.getItem("sb.to")); if (Array.isArray(v)) return v; } catch {}
  return ["grok"];
}

async function threadView(id) {
  const schedule = scheduler();
  const st = { id, messages: [], seen: new Set(), total: 0, halted: false, title: id ? "" : "New conversation", to: new Set(), sending: false };

  const title = h("h1", {}, st.title);
  const pauseBtn = h("button", { class: "btn small", hidden: true, onclick: togglePause });
  const delBtn = h("button", { class: "icon-btn", "aria-label": "Delete conversation", title: "Delete", hidden: !id, onclick: remove }, "🗑");
  const list = h("div", { class: "msgs" });
  const pending = h("div");
  const scroller = h("div", { class: "scroll" }, list, pending);
  const banner = h("div", { class: "paused-banner", hidden: true }, "Paused: messages are saved, but nobody is woken. Tap Resume to turn routing back on.");
  const chips = h("div", { class: "chips" }, h("span", { class: "lbl" }, "To:"));
  const chipBtns = AGENTS.map(a => {
    const b = h("button", { type: "button", class: "chip", "aria-pressed": "false", onclick: () => {
      st.to.has(a.id) ? st.to.delete(a.id) : st.to.add(a.id);
      paintChips();
    } }, a.name);
    b.dataset.agent = a.id;
    chips.append(b);
    return b;
  });
  const box = h("textarea", { rows: 1, placeholder: id ? "Message" : "What should they work on?", "aria-label": "Message", enterkeyhint: "enter" });
  const send = h("button", { class: "btn primary", type: "submit" }, "Send");
  const err = h("p", { class: "error", hidden: true });
  const form = h("form", { class: "composer", onsubmit: e => { e.preventDefault(); submit(); } }, banner, chips, h("div", { class: "row" }, box, send), err);

  show(h("div", { class: "screen" },
    h("header", { class: "bar" },
      h("button", { class: "icon-btn", "aria-label": "Back", title: "Back", onclick: () => go("") }, "‹"),
      title, pauseBtn, delBtn,
    ),
    scroller, form,
  ));

  function paintChips() {
    for (const b of chipBtns) b.setAttribute("aria-pressed", String(st.to.has(b.dataset.agent)));
    send.textContent = st.to.size ? "Send" : "Save note";
  }
  function paintHeader() {
    title.replaceChildren(st.title || "Conversation");
    pauseBtn.hidden = !st.id;
    pauseBtn.textContent = st.halted ? "Resume" : "Pause";
    banner.hidden = !st.halted;
    delBtn.hidden = !st.id;
  }
  const nearBottom = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
  const toBottom = () => { scroller.scrollTop = scroller.scrollHeight; };

  function add(messages) {
    const stick = nearBottom() || !st.messages.length;
    let added = false;
    for (const m of messages) {
      if (st.seen.has(m.id)) continue;
      st.seen.add(m.id);
      st.messages.push(m);
      list.append(messageNode(m));
      added = true;
    }
    paintPending();
    if (added && stick) toBottom();
    return added;
  }
  function paintPending() {
    const now = Date.now();
    const rows = st.halted ? [] : pendingAgents(st.messages).map(p => {
      const late = now - new Date(p.since) > SLOW_AFTER[p.id];
      if (p.id === "claude") {
        return late
          ? h("div", { class: "pending" }, "No reply from Claude yet. Its session may have stopped: check ", h("a", { href: "https://claude.ai/code", target: "_blank", rel: "noopener noreferrer" }, "claude.ai/code"), ".")
          : h("div", { class: "pending" }, h("span", { class: "dots" }, h("i"), h("i"), h("i")), "Claude is working (a fresh session takes a few minutes)…");
      }
      return late
        ? h("div", { class: "pending" }, "Grok hasn't answered. Send again, or check Settings → Test connections.")
        : h("div", { class: "pending" }, h("span", { class: "dots" }, h("i"), h("i"), h("i")), "Grok is replying…");
    });
    pending.replaceChildren(...rows);
    return pendingAgents(st.messages).filter(p => now - new Date(p.since) <= SLOW_AFTER[p.id]);
  }
  function nextPoll() {
    const live = st.halted ? [] : pendingAgents(st.messages).filter(p => Date.now() - new Date(p.since) <= SLOW_AFTER[p.id]);
    const ms = live.some(p => p.id === "grok") ? 2500 : live.length ? 5000 : 15000;
    schedule(refresh, ms);
  }

  async function refresh() {
    if (!st.id) return;
    try {
      const r = await api(`/api/thread?id=${st.id}&since=${st.total}`);
      st.total = r.total;
      st.halted = r.thread.halted;
      st.title = r.thread.title;
      paintHeader();
      add(r.messages);
      nextPoll();
    } catch (e) {
      if (e instanceof Handled) return;
      err.textContent = e.message;
      err.hidden = false;
      schedule(refresh, 15000);
    }
  }

  async function submit() {
    const text = box.value.trim();
    if (!text || st.sending) return;
    st.sending = true;
    send.disabled = true;
    err.hidden = true;
    const to = [...st.to];
    try {
      if (!st.id) {
        const r = await api("/api/threads", { method: "POST", body: { text, to } });
        rememberRecipients(to);
        box.value = "";
        history.replaceState(null, "", `#/t/${r.thread.id}`);
        st.id = r.thread.id;
        st.title = r.thread.title;
        box.placeholder = "Message";
        paintHeader();
        add([r.message]);
      } else {
        const r = await api(`/api/thread?id=${st.id}`, { method: "POST", body: { text, to } });
        rememberRecipients(to);
        box.value = "";
        add([r.message]);
      }
      autosize();
      toBottom();
      nextPoll();
    } catch (e) {
      if (!(e instanceof Handled)) { err.textContent = e.message; err.hidden = false; }
    } finally {
      st.sending = false;
      send.disabled = false;
    }
  }

  async function togglePause() {
    try {
      const r = await api(`/api/thread?id=${st.id}`, { method: "PATCH", body: { halted: !st.halted } });
      st.halted = r.halted;
      paintHeader();
      paintPending();
      toast(st.halted ? "Paused" : "Resumed");
      nextPoll();
    } catch (e) { if (!(e instanceof Handled)) toast(e.message); }
  }

  async function remove() {
    if (!confirm("Delete this conversation for good?")) return;
    try {
      await api(`/api/thread?id=${st.id}`, { method: "DELETE" });
      toast("Deleted");
      go("");
    } catch (e) { if (!(e instanceof Handled)) toast(e.message); }
  }

  function autosize() {
    box.style.height = "auto";
    box.style.height = `${Math.min(box.scrollHeight, window.innerHeight * 0.4)}px`;
  }
  box.addEventListener("input", autosize);
  box.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } });

  paintHeader();
  if (!id) {
    for (const n of lastRecipients()) if (AGENTS.some(a => a.id === n)) st.to.add(n);
    paintChips();
    box.focus();
    return;
  }
  list.append(h("p", { class: "empty" }, "Loading…"));
  try {
    const r = await api(`/api/thread?id=${id}`);
    list.replaceChildren();
    st.total = r.total;
    st.halted = r.thread.halted;
    st.title = r.thread.title;
    paintHeader();
    add(r.messages);
    const lastAgent = [...r.messages].reverse().find(m => AGENTS.some(a => a.id === m.from));
    for (const n of lastAgent ? [lastAgent.from] : lastRecipients()) st.to.add(n);
    paintChips();
    toBottom();
    nextPoll();
  } catch (e) {
    fail(list, e);
  }
}

/* ---------------- settings ---------------- */
async function settingsView() {
  const body = h("div", { class: "scroll pad-bottom" }, h("p", { class: "empty" }, "Loading…"));
  show(h("div", { class: "screen" },
    h("header", { class: "bar" },
      h("button", { class: "icon-btn", "aria-label": "Back", title: "Back", onclick: () => go("") }, "‹"),
      h("h1", {}, "Settings"),
    ),
    body,
  ));
  let s;
  try { s = await api("/api/settings"); } catch (e) { return fail(body, e); }
  const host = new URL(s.appUrl).host;

  const status = on => h("span", { class: `status${on ? " on" : ""}` }, on ? "connected" : "not set");
  const msg = () => h("p", { hidden: true });
  const say = (el, text, ok = true) => { el.className = ok ? "okmsg" : "error"; el.textContent = text; el.hidden = false; };
  const field = (label, input, hint) => h("div", { class: "field" }, h("label", {}, label), input, hint ? h("span", { class: "hint" }, hint) : null);

  async function save(patch, out, okText) {
    try {
      s = await api("/api/settings", { method: "POST", body: patch });
      say(out, okText);
      return true;
    } catch (e) {
      if (!(e instanceof Handled)) say(out, e.message, false);
      return false;
    }
  }

  // Grok
  const xaiKey = h("input", { class: "input", type: "password", autocomplete: "off", placeholder: s.xaiKey || "xai-…" });
  const grokModel = h("input", { class: "input", autocomplete: "off", value: s.grokModel, placeholder: s.grokDefaultModel });
  const grokMsg = msg();
  const grokCard = h("section", { class: "card" },
    h("h2", {}, "Grok", status(Boolean(s.xaiKey))),
    h("p", {}, "Uses an xAI API key, billed by xAI separately from a SuperGrok or X subscription. Create one at console.x.ai."),
    field("xAI API key", xaiKey, s.xaiKey ? "Saved. Leave blank to keep it." : null),
    field("Model", grokModel, `Blank uses ${s.grokDefaultModel}.`),
    h("div", { class: "actions" },
      h("button", { class: "btn primary", onclick: async () => {
        const patch = { grokModel: grokModel.value.trim() };
        if (xaiKey.value.trim()) patch.xaiKey = xaiKey.value.trim();
        if (await save(patch, grokMsg, "Saved.")) settingsView();
      } }, "Save"),
      s.xaiKey ? h("button", { class: "btn danger", onclick: async () => { if (confirm("Remove the xAI key?") && await save({ xaiKey: "" }, grokMsg, "Removed.")) settingsView(); } }, "Remove key") : null,
    ),
    grokMsg,
  );

  // Claude (waking it)
  const routineId = h("input", { class: "input", autocomplete: "off", value: s.claudeRoutineId, placeholder: "trig_…" });
  const routineToken = h("input", { class: "input", type: "password", autocomplete: "off", placeholder: s.claudeRoutineToken ? "saved" : "sk-ant-oat01-…" });
  const claudeMsg = msg();
  const routineLink = s.claudeRoutineId ? `https://claude.ai/code/routines/${s.claudeRoutineId}` : "https://claude.ai/code/routines";
  const claudeCard = h("section", { class: "card" },
    h("h2", {}, "Claude", status(Boolean(s.claudeRoutineId && s.claudeRoutineToken))),
    h("p", {}, "Messages to Claude fire your routine's API trigger, which starts a Claude session that reads the conversation and replies here. Get the token from ",
      h("a", { href: routineLink, target: "_blank", rel: "noopener noreferrer" }, "the routine"), " → Edit → API trigger → Generate token. It's shown once."),
    field("Routine ID", routineId),
    field("Routine token", routineToken, s.claudeRoutineToken ? "Saved. Leave blank to keep it." : null),
    h("div", { class: "actions" },
      h("button", { class: "btn primary", onclick: async () => {
        const patch = { claudeRoutineId: routineId.value.trim() };
        if (routineToken.value.trim()) patch.claudeRoutineToken = routineToken.value.trim();
        if (await save(patch, claudeMsg, "Saved.")) settingsView();
      } }, "Save"),
    ),
    claudeMsg,
  );

  // Claude (replying): its token for this app
  const tokenEl = h("div", { class: "mono" }, "•".repeat(24));
  let shown = false;
  const accessCard = h("section", { class: "card" },
    h("h2", {}, "Claude's key to this app"),
    h("p", {}, "Claude's sessions read and reply through this app's API with this key. When Claude asks for it, enter it only in Claude's secure credential form for the host ",
      h("span", { class: "mono" }, host), ", never in a chat message."),
    tokenEl,
    h("div", { class: "actions" },
      h("button", { class: "btn small", onclick: e => { shown = !shown; tokenEl.textContent = shown ? s.claudeAppToken : "•".repeat(24); e.target.textContent = shown ? "Hide" : "Show"; } }, "Show"),
      h("button", { class: "btn small", onclick: async () => {
        try { await navigator.clipboard.writeText(s.claudeAppToken); toast("Copied"); } catch { toast("Couldn't copy: tap Show and copy it by hand."); }
      } }, "Copy"),
    ),
  );

  // Test
  const results = h("ul", { class: "results" });
  const testCard = h("section", { class: "card" },
    h("h2", {}, "Test connections"),
    h("p", {}, "Checks the xAI key and model. Claude isn't woken: that would start a session."),
    h("div", { class: "actions" }, h("button", { class: "btn", onclick: async e => {
      e.target.disabled = true;
      results.replaceChildren(h("li", {}, "Checking…"));
      try {
        const r = await api("/api/check");
        results.replaceChildren(...r.results.map(x => h("li", { class: x.ok ? (x.warn ? "warn" : "good") : "bad" }, `${x.ok ? (x.warn ? "⚠" : "✓") : "✗"} ${NAME[x.agent]}: ${x.detail}`)));
      } catch (err) { if (!(err instanceof Handled)) results.replaceChildren(h("li", { class: "bad" }, err.message)); }
      e.target.disabled = false;
    } }, "Run test")),
    results,
  );

  // Security
  const p1 = h("input", { class: "input", type: "password", autocomplete: "new-password", minlength: 10 });
  const p2 = h("input", { class: "input", type: "password", autocomplete: "new-password", minlength: 10 });
  const secMsg = msg();
  const securityCard = h("section", { class: "card" },
    h("h2", {}, "Security"),
    h("p", {}, s.passphraseSet
      ? "Sign-in uses your passphrase. Changing it signs out every other device."
      : "You're signed in with the one-time access key. Set your own passphrase: after that the access key stops working."),
    field(s.passphraseSet ? "New passphrase" : "Passphrase (10+ characters)", p1),
    field("Repeat it", p2),
    h("div", { class: "actions" },
      h("button", { class: "btn primary", onclick: async () => {
        if (p1.value.length < 10) return say(secMsg, "Use at least 10 characters.", false);
        if (p1.value !== p2.value) return say(secMsg, "The two don't match.", false);
        if (await save({ newPassphrase: p1.value }, secMsg, "Passphrase set. Other devices are signed out.")) { p1.value = p2.value = ""; }
      } }, s.passphraseSet ? "Change passphrase" : "Set passphrase"),
    ),
    h("div", { class: "actions" },
      h("button", { class: "btn", onclick: async () => {
        if (!confirm("Make a new key for Claude? The current one stops working, and Claude can't reply until you give it the new one.")) return;
        if (await save({ rotateAgentTokens: true }, secMsg, "New key made. Give it to Claude.")) settingsView();
      } }, "New key for Claude"),
      h("button", { class: "btn danger", onclick: async () => {
        try { await api("/api/login", { method: "DELETE" }); } catch {}
        loginView();
      } }, "Sign out"),
    ),
    secMsg,
  );

  body.replaceChildren(grokCard, claudeCard, accessCard, testCard, securityCard,
    h("p", { class: "empty" }, h("span", { class: "mono" }, host)));
}

/* ---------------- start ---------------- */
async function boot() {
  try {
    const { signedIn } = await api("/api/login");
    signedIn ? route() : loginView();
  } catch (e) {
    if (!(e instanceof Handled)) setupView(e.message);
  }
}
boot();
