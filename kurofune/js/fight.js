// The rules of a fight. Numbers in, numbers out, so they can be tested without a picture.
import { angDiff, clamp } from './util.js';

export const WEAPONS = { // tough men take several blows; see FOES
  staff: { name: 'Staff', glyph: '\u68d2', dmg: 2, reach: 2.35, sweep: 2 }, sword: { name: 'Sword', glyph: '\u5200', dmg: 3, reach: 2.05, sweep: 1 }, pistol: { name: 'Pistol', glyph: '\u7b52', dmg: 8, reach: 34 },
};
export const ORDER = ['staff', 'sword', 'pistol'];
export const FOES = { // block: how often he stops a blow he can see coming. combo: how many cuts he makes in a row. pause: how long he waits between attacks.
  guard: { tough: 6, weapon: 'spear', reach: 2.55, block: 0.22, combo: 1, pause: [0.9, 1.9] }, camp: { tough: 6, weapon: 'spear', reach: 2.55, block: 0.28, combo: 1, pause: [0.8, 1.6] }, isle: { tough: 6, weapon: 'spear', reach: 2.55, block: 0.2, combo: 1, pause: [0.9, 1.9] },
  ronin: { tough: 7, weapon: 'sword', reach: 2.05, block: 0.3, combo: 2, pause: [0.8, 1.6] }, chief: { tough: 15, weapon: 'sword', reach: 2.05, block: 0.42, combo: 3, pause: [0.6, 1.3] }, captain: { tough: 18, weapon: 'sword', reach: 2.05, block: 0.42, combo: 2, pause: [0.7, 1.4] },
  keeper: { tough: 99, weapon: 'staff', reach: 2.35, block: 0.3, combo: 1, pause: [1.3, 2.2] },
};
export const CHAIN = ['right', 'left', 'over'];
// Seconds against recorded pose. hit is the moment it lands; next is when the following blow may begin; step is how far he moves in.
export const MOVE = {
  player: { right: { at: [[0, 2], [0.15, 10], [0.27, 18], [0.38, 23], [0.62, 27]], hit: 0.26, next: 0.38, end: 0.62, step: 0.55 }, left: { at: [[0, 0], [0.11, 5], [0.24, 14], [0.34, 19], [0.6, 24]], hit: 0.23, next: 0.36, end: 0.6, step: 0.45 }, over: { at: [[0, 0], [0.2, 7], [0.34, 14], [0.46, 19], [0.86, 23]], hit: 0.33, next: 0.7, end: 0.86, step: 0.6 } },
  foe: { right: { at: [[0, 2], [0.4, 9], [0.52, 11], [0.68, 18], [0.8, 23], [1.15, 27]], hit: 0.66, next: 0.82, end: 1.15, step: 0.6 }, left: { at: [[0, 0], [0.24, 5], [0.34, 7], [0.5, 14], [0.62, 19], [1, 24]], hit: 0.49, next: 0.66, end: 1, step: 0.5 }, over: { at: [[0, 0], [0.36, 7], [0.5, 8], [0.64, 14], [0.76, 19], [1.3, 23]], hit: 0.63, next: 1.1, end: 1.3, step: 0.6 }, lunge: { at: [[0, 0], [0.42, 8], [0.56, 9.5], [0.72, 17], [0.9, 21], [1.35, 40]], hit: 0.69, next: 1.1, end: 1.35, step: 0.7 } },
};
export function frameAt(move, t) { const a = move.at; let i = 0; while (i < a.length - 2 && t > a[i + 1][0]) i++; const [t0, f0] = a[i], [t1, f1] = a[i + 1]; return f0 + (f1 - f0) * clamp((t - t0) / (t1 - t0)); }

export const lands = ({ dx, dz, dy = 0, facing, reach, arc = 0.85 }) => { const d = Math.hypot(dx, dz); return d < reach && Math.abs(dy) < 1.5 && (d < 0.5 || Math.abs(angDiff(facing, Math.atan2(dx, dz))) < arc); };
export const faces = (ry, dx, dz, arc = 1.25) => Math.abs(angDiff(ry, Math.atan2(dx, dz))) < arc;

// What one blow does to a man. unaware: he has not noticed you. open: he has just been blocked, or is off balance. guarding: his weapon is up and he is facing you.
export function blow({ dmg, heavy = false, tough, guarding = false, open = false, unaware = false }) {
  if (unaware) return { kind: 'felled', left: 0 };
  if (guarding && !heavy) return { kind: 'blocked', left: tough };
  const left = tough - (dmg + (open ? 1 : 0) + (heavy && !guarding ? 2 : 0) - (guarding ? 1 : 0)); return { kind: left <= 0 ? 'felled' : guarding ? 'broken' : 'hit', left: Math.max(0, left) };
}
// Holding a guard is tiring: each blow stopped costs one, and it comes back with a moment's rest.
export const POISE = 3, TIMED = 0.24; // a guard raised this shortly before the blow throws the other man right off
export function parry(poise, since) { const timed = since < TIMED; return timed ? { kind: 'timed', poise: Math.min(POISE, poise + 1), reel: 1.5 } : poise <= 1 ? { kind: 'broken', poise: 0, reel: 0.25 } : { kind: 'blocked', poise: poise - 1, reel: 0.8 }; }

// How one opponent thinks. Give him the distance, whether it is his turn, and whether a blow is coming; he says how to move and when he strikes.
export class Brain {
  constructor(kind, rnd = Math.random) { this.f = FOES[kind]; this.rnd = rnd; this.state = 'measure'; this.t = 0.15 + rnd() * 0.5; this.wary = 0; this.side = rnd() < 0.5 ? -1 : 1; this.combo = 0; this.move = null; this.seen = false; }
  pause() { const [a, b] = this.f.pause; return a + (b - a) * this.rnd(); }
  get busy() { return this.state === 'strike'; }
  // open: he has been thrown off balance and cannot get his guard up. Otherwise a man who is hit is quick to cover himself.
  reel(t, open = false) { this.t = this.state === 'reel' ? Math.max(t, this.t) : t; this.state = 'reel'; this.open = open; this.move = null; this.combo = 0; if (!open) this.wary = Math.min(2.5, this.wary + 1); }
  covers() { this.seen = true; if (this.rnd() >= Math.min(0.88, this.f.block + this.wary * 0.3)) return false; this.state = 'guard'; this.t = 0.5; return true; }
  stopped() { this.wary = Math.max(0, this.wary - 0.7); this.t = 0.12; this.answer = true; } // he stopped your blow, and answers it
  begin(name) { this.state = 'strike'; this.move = name; this.t = 0; this.done = false; }
  // in: d, turn (may he attack), coming (a blow aimed at him is on its way), open (you cannot stop him just now). out: go: -1 to 1 along the line to you, side: -1 to 1 round you, hit
  update(dt, { d, turn, coming = false, open = false }) {
    const f = this.f, out = { go: 0, side: 0, hit: false, began: false }, near = f.reach * (f.weapon === 'spear' ? 0.95 : 0.88); if (!coming) this.seen = false; this.wary = Math.max(0, this.wary - dt * 0.3);
    if (this.state === 'reel') { this.t -= dt; if (!this.open && this.t < 0.3 && coming && !this.seen && this.covers()) return out; if (this.t <= 0) { this.state = 'measure'; this.t = 0.05 + this.rnd() * 0.35; } out.go = -0.25; return out; }
    if (this.state === 'guard') { this.t -= dt; if (this.t <= 0) { this.state = 'measure'; this.t = this.answer || this.rnd() < 0.55 ? 0 : this.pause() * 0.6; this.answer = false; } return out; }
    if (this.state === 'strike') {
      const m = MOVE.foe[this.move], was = this.t; this.t += dt; if (was < m.hit && this.t >= m.hit) { out.hit = true; this.done = true; } if (was < m.hit) out.go = d > near * 0.9 ? 0.5 : 0;
      if (this.t >= m.next && this.combo > 1 && d < f.reach + 0.5) { this.combo--; this.begin(CHAIN[(CHAIN.indexOf(this.move) + 1) % 3]); out.began = true; } else if (this.t >= m.end) { this.state = 'measure'; this.t = this.pause(); this.move = null; }
      return out;
    }
    if (coming && !this.seen && this.covers()) return out;
    this.t -= dt * (open ? 2 : 1); const want = turn ? near : f.reach + 1.3; out.go = clamp((d - want) * 1.6, -1, 1); if (Math.abs(out.go) < 0.35) out.side = this.side * (turn ? 0.45 : 0.75); if (this.rnd() < dt * 0.35) this.side = -this.side;
    if (turn && this.t <= 0 && d < f.reach + 0.25) { this.combo = 1 + Math.floor(this.rnd() * f.combo); this.begin(f.weapon === 'spear' ? 'lunge' : CHAIN[0]); out.began = true; }
    return out;
  }
}
// A blow that lands late in his wind-up does not stop him, unless it is a heavy one.
export const pressesOn = (brain, heavy) => brain.state === 'strike' && !brain.done && brain.t > 0.3 && !heavy;
export const strengthMax = (S) => (S.jacket ? 5 : 3);
export const mendTime = (S) => (S.jobs?.road === 'done' ? 5 : 9);
