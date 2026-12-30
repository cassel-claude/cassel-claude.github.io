// Spoken lines. A recording is filed under who speaks and exactly what is said, so the script itself is the index:
// change a line in the story and tests/voice.test.mjs will say that it needs recording again.
import { plain } from './language.js';
import { voiceOut, duck } from './audio.js';
import { PACKS, CLIPS } from '../voice/index.js';

const KEY = 'kurofune.voice', read = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const clipId = (by, text) => { let h = 0x811c9dc5; for (const c of `${by}|${plain(text)}`) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0; return h.toString(36); };
export const seconds = (by, text) => (on ? CLIPS[clipId(by, text)]?.[3] || 0 : 0);

let on = read(), now = null; // now: the sound in the air
let line = null, next = null; // the lines being said and waiting to be said
const packs = {}, ready = new Map(), pause = (s) => new Promise((ok) => setTimeout(ok, s * 1000));

const pack = (i) => (packs[i] ??= fetch(new URL(`../voice/${PACKS[i]}.mp3`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).catch(() => { delete packs[i]; return null; }));
async function load(id, ac) { // each pack is many short recordings end to end; only the one needed is decoded
  if (ready.has(id)) return ready.get(id);
  const [p, from, size] = CLIPS[id], all = await pack(p); if (!all) return null;
  const sound = await new Promise((ok) => { try { const q = ac.decodeAudioData(all.slice(from, from + size), ok, () => ok(null)); q?.catch?.(() => ok(null)); } catch { ok(null); } });
  if (sound) { ready.set(id, sound); if (ready.size > 24) ready.delete(ready.keys().next().value); }
  return sound;
}
export async function preload() { for (let i = 0; i < PACKS.length && on; i++) await pack(i); }

function play(sound, { p, gain = 1, pan = 0 }, { ac, out }) {
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = sound; g.gain.value = gain; s.connect(g);
  if (pan && ac.createStereoPanner) { const q = ac.createStereoPanner(); q.pan.value = pan; g.connect(q).connect(out); } else g.connect(out);
  now = { s, g, p, ac }; if (p) p.talking = true; duck(true); s.start(); return pause(sound.duration);
}
function quiet() { if (now?.p) now.p.talking = false; now = null; }
export function stop() { // cut off mid-word, but without a click
  for (const l of [line, next]) if (l) l.dead = true; line = next = null; if (!now) return;
  const { s, g, ac } = now, t = ac.currentTime; g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0.0001, t + 0.05); try { s.stop(t + 0.06); } catch { /* already over */ } quiet(); duck(false);
}
export const speaking = () => !!line;

// Say these one after another: { by, text, p: the person moving their hands, gain, pan }. Returns false if nothing will be heard.
// keep: whoever speaks next waits for this to finish. wait: let whoever is talking finish first.
export function speak(items, { keep = false, wait = false } = {}) {
  const air = on && voiceOut(), said = air ? items.filter((i) => i && CLIPS[clipId(i.by, i.text)]) : [], after = line && (line.keep || wait) ? line : null;
  if (!said.length) { if (!after) stop(); return false; }
  const me = { keep, dead: false }; if (after) { if (next) next.dead = true; next = me; } else { stop(); line = me; } for (const i of said) if (i.p && i.p !== now?.p) i.p.talking = false;
  me.over = (async () => {
    if (after) { await after.over; if (me.dead) return; next = null; line = me; await pause(0.15); }
    for (const [n, i] of said.entries()) {
      const asked = performance.now(), sound = await load(clipId(i.by, i.text), air.ac); if (n) await pause(0.25);
      if (me.dead) return; if (!sound || performance.now() - asked > 3000) continue; // too late to be of use: the words are on screen
      await play(sound, i, air); if (me.dead) return; quiet();
    }
    line = null; duck(false);
  })();
  return true;
}

// ---- the switch, in as many places as it is drawn
const label = () => document.querySelectorAll('.voice').forEach((b) => { b.textContent = `Voices: ${on ? 'on' : 'off'}`; b.setAttribute('aria-pressed', on); });
export function toggle() { on = !on; try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* lasts until the page closes */ } if (on) preload(); else stop(); label(); return on; }
export function bindSwitch() { document.querySelectorAll('.voice').forEach((b) => (b.onclick = toggle)); label(); }
