// The player's side of a fight, and passing the time: everything here is mixed into the Game class in main.js.
import * as THREE from '../vendor/three.module.min.js';
import { angDiff, clamp, damp, lerp } from './util.js';
import * as W from './world.js';
import { CHAIN, ORDER, POISE, WEAPONS, blow, faces, lands, mendTime, parry, pressesOn, strengthMax } from './fight.js';
import { sfx } from './audio.js';
import { touch } from './ui.js';

const muzzle = new THREE.Vector3();
export const brawl = {
  readyToFight() { Object.assign(this, { turns: new Set(), poise: POISE, guardAt: -9, reeling: 0, slow: 0, shake: 0, chain: -1, load: 0, muzzleT: 0, waits: [] }); const p = this.player; if (p.hold) { p.hold = null; p.next = null; } p.play = null; p.flat = 0; p.move = null; },
  get brandished() { const h = this.player?.hold; return this.mode === 'play' && !!h && h.want && h.k > 0.4; },
  equip() { const p = this.player, S = this.S; for (const id of ORDER) { if (S.arms.includes(id)) p.arm(id); else p.disarm(id); } if (!S.arms.length) p.hold = null; },
  give(id, text, glyph) { if (!this.S.arms.includes(id)) this.S.arms.push(id); this.equip(); sfx('learn'); this.ui.toast(text, glyph || WEAPONS[id].glyph); if (!this.S.toldArms) { this.S.toldArms = true; this.ui.toast(touch ? 'Weapon draws it. Strike hits, Guard stops a blow.' : 'Click or F strikes. Hold R or the right button to guard. 1, 2 and 3 choose a weapon, X puts it away.'); } },
  takeUp(id) { const p = this.player, S = this.S; if (!S.arms.includes(id)) return; if (p.hold?.id === id && p.hold.want) { this.putAway(); return; } p.draw(id); S.last = id; sfx(id === 'staff' ? 'whoosh' : 'draw'); if (id === 'pistol' && !this.loaded && S.shots) this.load = 0; },
  putAway() { const h = this.player.hold; if (h) { h.want = 0; this.player.next = null; } },

  // ---- what the watchmen's brains ask about you
  turnFor(k, d) { // no more than two come at you together
    const T = this.turns; if (T.has(k)) { if (!k.brain.busy && this.time - k.turnAt > 2.4 && T.size >= 2 && this.guards.some((q) => q !== k && !T.has(q) && q.state === 'chase' && q.ready)) { T.delete(k); return false; } return true; }
    if (T.size < 2 && d < 4.4) { T.add(k); k.turnAt = this.time; return true; } return false;
  },
  aimedAt(k) { const p = this.player, m = p.move; return !!m && m.t < m.m.hit && lands({ dx: k.x - p.x, dz: k.z - p.z, dy: k.y - p.y, facing: p.ry, reach: WEAPONS[p.hold?.id || 'staff'].reach + 0.7, arc: 0.7 }); },
  warn(k) { k.warnAt = this.time; sfx('ready'); },
  spark(x, y, z, steel) { this.puff(x, y, z, 0.05, steel ? 0xffd890 : 0xd9c39a, steel ? 7 : 4); },
  struckBy(k) { // his blow arrives
    const p = this.player, f = k.foe, dx = p.x - k.x, dz = p.z - k.z; if (!lands({ dx, dz, dy: p.y - k.y, facing: k.ry, reach: f.reach + 0.1, arc: 0.55 })) { sfx('whoosh'); return; }
    const mx = (p.x + k.x) / 2, mz = (p.z + k.z) / 2, back = Math.cos(angDiff(p.ry, Math.atan2(dx, dz)));
    if (this.guarding && faces(p.ry, -dx, -dz)) {
      const r = parry(this.poise, this.time - this.guardAt), steel = p.hold.id === 'sword' && f.weapon !== 'staff'; this.poise = r.poise; this.poiseAt = this.time; k.brain.reel(r.reel, true); k.move = null; k.jerk(r.kind === 'timed' ? -5 : -2.4, 1.5); k.push = r.kind === 'timed' ? 0.8 : 0.35; sfx(steel ? 'clang' : 'clack'); this.spark(mx, p.y + 1.3, mz, steel); this.slow = r.kind === 'timed' ? 0.11 : 0.05; this.shake = 0.35; p.jerk(-1.6, 0.8); this.story.sparEvent?.(k, 'blocked');
      if (r.kind === 'broken') { this.reeling = 0.75; this.guardAt = -9; p.jerk(-4.5, 0); if (!this.S.toldBroken) { this.S.toldBroken = true; this.ui.toast('Your guard is beaten down. Give your arms a moment between blows.', '\u5d29'); } } return;
    }
    p.jerk(-5.5 * back, 2.5); this.reeling = 0.4; p.move = null; this.queued = false; this.shake = 0.8; this.slow = 0.07; if (this.story.sparEvent?.(k, 'hit')) { sfx('thud'); return; } this.hurt(k);
  },

  // ---- your blows
  foeNear(r = 7) { let b = null, bd = r; const p = this.player; for (const k of this.guards) if (k.state === 'chase') { const d = Math.hypot(k.x - p.x, k.z - p.z); if (d < bd && Math.abs(k.y - p.y) < 1.8) { bd = d; b = k; } } return b; },
  aim(reach) { // the man you most likely mean
    const p = this.player, mx = this.moving ? Math.atan2(this.dirX, this.dirZ) : this.yaw; let b = null, bs = 9; for (const k of this.guards) if (k.state !== 'down') { const dx = k.x - p.x, dz = k.z - p.z, d = Math.hypot(dx, dz); if (d > reach || Math.abs(k.y - p.y) > 1.6) continue; const a = Math.atan2(dx, dz), off = Math.min(Math.abs(angDiff(mx, a)), Math.abs(angDiff(p.ry, a)) + 0.2), s = off * 1.3 + d / reach + (k.state === 'chase' ? 0 : 0.35); if (off < 1.7 && s < bs) { bs = s; b = k; } } return b;
  },
  swing() {
    const p = this.player, h = p.hold, S = this.S; if (this.reeling > 0 || p.swim > 0.3 || p.play) return;
    if (!h || !h.want) { if (S.arms.length) this.takeUp(S.arms.includes(S.last) ? S.last : S.arms.at(-1)); else if (!(this.emptyAt > this.time)) { this.emptyAt = this.time + 12; this.ui.toast('Your hands are empty.', '\u624b'); } return; }
    if (h.k < 0.85) { this.queued = true; return; } if (h.id === 'pistol') { this.shoot(); return; } const m = p.move; if (m && m.t < m.m.next) { this.queued = true; return; }
    this.queued = false; this.chain = m || this.time - this.swungAt < 0.45 ? (this.chain + 1) % 3 : 0; const name = CHAIN[this.chain]; p.strike(name, 'player'); p.move.step = true; this.landed_ = false; const reach = WEAPONS[h.id].reach, k = this.aim(reach + 1.5); this.target = k; const d = k ? Math.hypot(k.x - p.x, k.z - p.z) : 9; this.stepIn = k ? clamp(d - reach * 0.74, 0, p.move.m.step + 0.35) : 0.25; if (!k) this.swingTo = this.moving ? Math.atan2(this.dirX, this.dirZ) : this.yaw; this.crouched = this.crouched && !!k && k.state !== 'chase'; sfx('whoosh');
  },
  connect() { // the moment the blow gets there
    const p = this.player, id = p.hold.id, w = WEAPONS[id], heavy = p.move.name === 'over' && !!this.S.heavy; let n = 0;
    for (const k of this.guards.filter((q) => q.state !== 'down').sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))) { if (n >= w.sweep) break; if (!lands({ dx: k.x - p.x, dz: k.z - p.z, dy: k.y - p.y, facing: p.ry, reach: w.reach + 0.15, arc: 0.8 })) continue; n++; this.land(k, w.dmg, heavy, id); }
  },
  land(k, dmg, heavy, id) {
    const p = this.player, dx = k.x - p.x, dz = k.z - p.z, front = faces(k.ry, -dx, -dz, 1.5), unaware = k.state !== 'chase' && !front && !k.spar, steel = id === 'sword' && k.foe.weapon !== 'staff', x = k.x - dx * 0.35, z = k.z - dz * 0.35;
    const r = blow({ dmg, heavy, tough: k.tough, guarding: k.brain.state === 'guard' && front && id !== 'pistol', open: k.brain.state === 'reel', unaware }); const back = Math.cos(angDiff(k.ry, Math.atan2(dx, dz))); this.shake = Math.max(this.shake, 0.4);
    if (k.spar) { if (r.kind === 'blocked') { sfx('clack'); this.spark(x, p.y + 1.3, z); k.jerk(-1.5, 1); this.slow = 0.04; this.rebound(k); } else { sfx('thud'); k.jerk(back * 4, 2); k.brain.reel(0.8); k.move = null; this.slow = 0.06; } this.story.sparEvent(k, r.kind === 'blocked' ? 'stopped' : 'landed', heavy, p.move?.name); return; }
    k.tough = r.left; if (r.kind === 'blocked') { sfx(steel ? 'clang' : 'clack'); this.spark(x, p.y + 1.35, z, steel); k.jerk(-1.6, 1); this.slow = 0.05; this.rebound(k); return; }
    sfx(id === 'sword' ? 'cut' : id === 'pistol' ? 'hit' : 'thud'); this.slow = r.kind === 'felled' ? 0.12 : 0.06; k.jerk((heavy ? 7 : 4.5) * back, this.chain === 1 ? -3 : 3); this.puff(x, p.y + 1.1, z, 0.12, 0xb9a88a, 3);
    if (r.kind === 'felled') { k.drop(this, front ? 'back' : 'front'); this.story.felled?.(k); return; } if (!pressesOn(k.brain, heavy)) { k.brain.reel(r.kind === 'broken' ? 1.2 : heavy ? 0.7 : 0.42, r.kind === 'broken'); k.move = null; k.push = heavy ? 0.9 : 0.3; } if (k.state !== 'chase') k.raise(this);
  },
  rebound(k) { this.reeling = Math.max(this.reeling, 0.28); this.queued = false; this.swungAt = -9; this.player.move = null; this.player.jerk(-1.8, 1); k.brain.stopped(); }, // your blow is stopped, and so are you
  shoot() {
    const p = this.player, h = p.hold, S = this.S; if (!this.loaded) { if (!S.shots) this.ui.toast('No powder and shot left.', '\u7a7a'); return; } if (h.low > 0.35) { this.raise = this.time + 1.2; this.queued = true; return; } this.queued = false; this.loaded = false; S.shots--; this.load = 0; h.kick = 1; this.raise = this.time + 0.5; p.jerk(-3, 0); this.shake = 1; this.slow = 0.04; sfx('shot');
    (p.tool ||= p.tools[h.id]).updateMatrixWorld(true); muzzle.set(0, 0.036, 0.46).applyMatrix4(p.tool.matrixWorld); this.muzzleT = 0.07; this.puff(muzzle.x, muzzle.y, muzzle.z, 0.1, 0xffe1a0, 3); const s = Math.sin(p.ry), o = Math.cos(p.ry); for (let i = 0; i < 6; i++) this.fx.push({ x: muzzle.x + s * i * 0.12, y: muzzle.y, z: muzzle.z + o * i * 0.12, vx: s * (2.4 - i * 0.2) + (Math.random() - 0.5) * 0.7, vy: 3 + Math.random() * 0.6, vz: o * (2.4 - i * 0.2) + (Math.random() - 0.5) * 0.7, t: 0, life: 1.7 + Math.random(), s: 0.16 + i * 0.03, c: new THREE.Color(0xd9d4c8) });
    const k = this.gunMark(); if (k) { const d = Math.hypot(k.x - p.x, k.z - p.z); if (Math.random() < lerp(1, 0.6, clamp((d - 10) / 24))) this.land(k, WEAPONS.pistol.dmg, false, 'pistol'); }
    for (const q of this.guards) if (q.state !== 'down' && !q.spar && !q.outlaw && Math.hypot(q.x - p.x, q.z - p.z) < 75) { if (q.state !== 'chase' && Math.hypot(q.x - p.x, q.z - p.z) < 26) q.raise(this); else q.tell(p.x, p.z); }
  },
  gunMark() { const p = this.player; let b = null, bs = 1; for (const k of this.guards) if (k.state !== 'down' && !k.spar) { const dx = k.x - p.x, dz = k.z - p.z, d = Math.hypot(dx, dz); if (d > WEAPONS.pistol.reach) continue; const off = Math.abs(angDiff(this.yaw, Math.atan2(dx, dz))), s = off / (0.16 + 0.9 / Math.max(d, 1)) + d / 120; if (s < bs && W.clearView(p.x, p.y + 1.5, p.z, k.x, k.y + 1.3, k.z)) { bs = s; b = k; } } return b; },

  // Read the hands, once a frame, before the feet. Returns how fast he may move and which way he must face.
  fists(dt, keys, tap) {
    const p = this.player, S = this.S, h = p.hold, on = (...k) => k.some((c) => keys.has(c)); this.reeling = Math.max(0, this.reeling - dt); if (this.time - (this.poiseAt || 0) > 1.4 && this.poise < POISE) { this.poise++; this.poiseAt = this.time - 0.7; }
    for (const [i, id] of ORDER.entries()) if (tap.has('Digit' + (i + 1)) && S.arms.includes(id)) this.takeUp(id); if (tap.has('KeyX')) this.putAway(); if (tap.has('Arms')) { const i = h?.want ? S.arms.indexOf(h.id) : -1, a = [...ORDER.filter((q) => S.arms.includes(q))], j = h?.want ? a.indexOf(h.id) + 1 : 0; if (j < a.length) this.takeUp(a[j]); else if (i >= 0) this.putAway(); }
    if (p.swim > 0.4 && h) { h.want = 0; } const gun = h?.id === 'pistol', armed = !!h && h.want && h.k > 0.85 && !p.play;
    const g = armed && !gun && this.reeling <= 0 && !(p.move && p.move.t < p.move.m.next) && on('KeyR', 'Mouse2'); if (g && !this.guarding) { this.guardAt = this.time; p.move = null; this.queued = false; } this.guarding = p.guarding = g; if (g) this.chain = -1;
    if (tap.has('KeyF') || tap.has('Mouse0')) this.swing(); else if (this.queued && !(p.move && p.move.t < p.move.m.next)) this.swing();
    const foe = armed || (h && h.want) ? this.foeNear() : null, up = gun && (on('KeyR', 'Mouse2') || this.raise > this.time), m = p.move; p.ready = !!h && h.want && (up || (!gun && (!!foe || g || !!m || this.time - (this.swungAt || -9) < 1.6))); if (m) this.swungAt = this.time;
    if (gun && armed) { if (!this.loaded && S.shots && this.reeling <= 0 && !up) { if (!this.load) sfx('ram'); this.load += dt; if (this.load > 3.8) { this.loaded = true; this.load = 0; sfx('draw'); this.ui.toast('Loaded.', '\u88c5'); } } h.load = damp(h.load || 0, !this.loaded && S.shots && !up && this.load > 0.05 ? 1 : 0, 8, dt); const k = up ? this.gunMark() : null; h.aim = damp(h.aim || 0, up ? (k ? Math.atan2(k.y + 1.2 - p.y - 1.45, Math.hypot(k.x - p.x, k.z - p.z)) : clamp(-this.pitch * 0.8, -0.5, 0.5)) : 0, 12, dt); if (k) this.gunAt = Math.atan2(k.x - p.x, k.z - p.z); else this.gunAt = this.yaw; }
    if (m && !this.landed_ && m.t >= m.m.hit) { this.landed_ = true; this.connect(); }
    if (m && this.stepIn > 0 && m.t > m.m.hit - 0.2 && m.t < m.m.hit + 0.02) { const v = (this.stepIn / 0.2) * dt, x = p.x + Math.sin(p.ry) * v, z = p.z + Math.cos(p.ry) * v; if (W.groundAt(x, z, p.y) - p.y < 0.6) { p.x = x; p.z = z; } }
    let face; if (m && m.t < m.m.hit + 0.05) { const k = this.target; face = k && k.state !== 'down' ? Math.atan2(k.x - p.x, k.z - p.z) : this.swingTo; } else if (up) face = this.gunAt; else if (foe && !gun && p.ready) face = Math.atan2(foe.x - p.x, foe.z - p.z); else if (g) face = this.yaw;
    this.foe_ = foe; return { face, quick: m ? 22 : 10, v: m ? 0.35 : g ? 0.45 : this.reeling > 0 ? 0.4 : up ? 0.5 : face !== undefined ? 0.82 : 1, run: face === undefined };
  },
  mendAll() { this.strength = strengthMax(this.S); },
  mend_(dt, chased) { const max = strengthMax(this.S); if (this.strength < max && !chased && (this.mend += dt) > mendTime(this.S)) { this.strength++; this.mend = 0; } },

  // ---- passing the time
  pause(t) { return this.manual ? Promise.resolve() : new Promise((ok) => this.waits.push({ at: this.time + t, ok })); },
  tickWaits() { if (!this.waits?.length) return; const due = this.waits.filter((w) => w.at <= this.time); if (due.length) { this.waits = this.waits.filter((w) => w.at > this.time); due.forEach((w) => w.ok()); } },
  whyNotRest() { const p = this.player; return this.wanted > 0 || this.guards.some((k) => k.state === 'chase') ? 'Not while they are looking for you.' : p.swim > 0.3 ? 'Not in the water.' : W.inZone(p.x, p.z) ? 'Not here. Find somewhere you are not a trespasser.' : null; },
  async rest() { // sit down anywhere quiet and let the hours go by
    if (this.freeze || this.ui.busy || this.passing) return; const no = this.whyNotRest(); if (no) { this.ui.toast(no, '\u5426'); return; }
    const all = [['Until night falls', 20.5], ['Until the small hours', 1.5], ['Until dawn', 6], ['Until midday', 12]].map(([t, h]) => [t, h, (h - this.hour + 24) % 24]).filter((o) => o[2] > 0.75).sort((a, b) => a[2] - b[2]); this.freeze = true; document.exitPointerLock?.();
    const i = await this.ui.choose('You', 'You look for somewhere to sit. How long will you stay?', [...all.map((o) => o[0]), 'Not now']); this.ui.hush(); if (i < 0 || i >= all.length) { this.freeze = false; return; } await this.passTime(all[i][1]);
  },
  async passTime(h, fire) {
    this.freeze = true; this.putAway(); this.crouched = false; const p = this.player, from = this.hour, add = (h - from + 24) % 24 || 24; if (fire) p.ry = Math.atan2(fire.x - p.x, fire.z - p.z); await this.pause(0.35); p.sit(true); await this.pause(1.6);
    if (h !== 12) this.ui.caption('', null, h > 12 || h < 3 ? 'You wait until the lamps are lit.' : 'You sleep. The surf does most of the talking.', 5);
    if (this.manual) this.hour = h; else await new Promise((ok) => { this.passing = { from, add, t: 0, T: 3.2 + add * 0.3, ok }; }); this.dawn(from); this.mendAll(); p.sit(false); await this.pause(1.5); this.freeze = false; this.save();
  },
  dawn(from) { // men who were felled are back at their posts by morning
    if (from === 6 || (30 - from) % 24 > (this.hour - from + 24) % 24) return; const p = this.player; for (const k of this.guards) if (k.state === 'down' && !k.outlaw && Math.hypot(k.x - p.x, k.z - p.z) > 25) { k.recover(); [k.x, k.z] = k.route[0]; k.ry = k.homeRy; }
  },
  tickPassing(dt, tap) { const q = this.passing; q.t += dt; const u = clamp(q.t / q.T), e = u * u * (3 - 2 * u); this.hour = (q.from + q.add * e) % 24; this.yaw += dt * 0.07 * Math.sin(Math.PI * u); if (u >= 1 || tap.has('KeyE') || tap.has('KeyT')) { this.passing = null; q.ok(); } },
};
