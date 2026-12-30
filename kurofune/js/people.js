// Everyone on foot: how they look, how they move, and how watchmen think.
import * as THREE from '../vendor/three.module.min.js';
import { Mesher, INK, solid, twoSided } from './mesher.js';
import { angDiff, clamp, damp, lerp, rng } from './util.js';
import { clearView, groundAt, inZone, inCover, resolve } from './world.js';
import { noticeRate } from './stealth.js';

const LOOKS = {
  pilot: { robe: 0x2f4a63, legs: 0x6a4a34, skin: INK.skinPale, hair: 0x8a5a2e, beard: 1, west: 1, collar: 1, size: 1.06 },
  shino: { robe: 0x6d3f63, legs: 0x4c2c48, sash: INK.goldPale, long: 1, skirt: 1, cross: 1, size: 0.93 },
  headman: { robe: 0x4d5a4a, legs: 0x3a3f38, topknot: 1, white: 1, size: 0.95 }, widow: { robe: 0x39566f, legs: 0x2c4054, skirt: 1, scarf: 0xe5dcc6, size: 0.88 },
  fisher: { robe: 0x3c6076, legs: INK.skin, kasa: 1 }, farmer: { robe: 0x8a6d4a, legs: 0x5d4b38, band: 1 }, wife: { robe: 0x9a4f3f, legs: 0x73392e, skirt: 1, scarf: 0xd9cfb6, size: 0.92 },
  merchant: { robe: 0x3a3532, legs: 0x26221f, sash: 0x8c6a3a, topknot: 1, coat: 0x5b5148 }, padre: { robe: 0x211d1f, legs: 0x211d1f, skirt: 1, cross: 1, skin: INK.skinPale, beard: 1, hair: 0x5b4a3c, west: 1, cape: 0x211d1f },
  guard: { robe: 0x2b3a4a, legs: 0x2a2624, armour: INK.azurite, jingasa: 1, spear: 1 }, camp: { robe: 0x4a2b26, legs: 0x2a2624, armour: 0x8d3222, jingasa: 1, spear: 1 },
  captain: { robe: 0x3b2a2a, legs: 0x231f1e, armour: 0x6e2a1e, helmet: 1, sword: 1, size: 1.04 }, isle: { robe: 0x504a3e, legs: 0x33302a, armour: 0x4a4f4a, jingasa: 1, spear: 1 },
};
const shared = {};
function parts(kind) {
  if (shared[kind]) return shared[kind];
  const o = LOOKS[kind], skin = o.skin || INK.skin, hair = o.white ? 0xb9b4aa : o.hair || INK.hair;
  const b = new Mesher(kind.length * 7 + 1); b.vary = 0.04;
  if (o.skirt) b.cyl(0, 0.06, 0, 0.3, 0.2, 0.86, 8, o.robe);
  else b.box(0, 0.72, 0, 0.4, 0.26, 0.27, o.west ? o.legs : o.robe, 0.95);
  b.box(0, 0.9, 0, 0.42, 0.56, 0.26, o.robe, 1.12, 1).box(0, 0.88, 0, 0.45, 0.11, 0.3, o.sash || (o.west ? 0x3a2a20 : INK.timberDark));
  if (!o.west) b.at(0, 1.1, 0.135, 0, () => b.box(0.05, 0, 0, 0.05, 0.36, 0.02, INK.goldPale), 0, 0.35);
  if (o.collar) b.box(0, 1.42, 0, 0.36, 0.06, 0.32, INK.plaster);
  if (o.coat) b.box(0, 0.62, -0.03, 0.52, 0.82, 0.27, o.coat, 1.02);
  if (o.cape) b.box(0, 0.5, -0.13, 0.52, 0.92, 0.1, o.cape, 0.85);
  if (o.armour) { b.box(0, 0.92, 0, 0.48, 0.48, 0.34, o.armour, 1.04); for (const s of [-1, 0, 1]) b.box(s * 0.16, 0.66, 0.1, 0.14, 0.26, 0.16, o.armour, 0.9); b.box(0, 1.1, 0.172, 0.13, 0.13, 0.02, INK.gold); for (const s of [-1, 1]) b.box(s * 0.31, 1.16, 0, 0.15, 0.28, 0.27, o.armour, 0.85); }
  b.cyl(0, 1.44, 0, 0.075, 0.07, 0.1, 6, skin).blob(0, 1.65, 0, 0.158, skin, 1.16, 0.03);
  b.box(0, 1.62, 0.15, 0.035, 0.06, 0.05, skin); for (const s of [-1, 1]) b.box(s * 0.06, 1.67, 0.148, 0.045, 0.02, 0.02, INK.hair);
  if (o.beard) b.blob(0, 1.555, 0.07, 0.12, hair, 0.85, 0.12);
  if (!o.helmet && !o.jingasa) b.blob(0, 1.73, -0.035, 0.165, o.scarf || hair, 0.78, 0.05);
  if (o.long) b.box(0, 0.95, -0.15, 0.24, 0.78, 0.07, hair, 1.1, 1);
  if (o.topknot) b.at(0, 1.87, -0.06, 0, () => b.box(0, 0, 0, 0.06, 0.07, 0.17, hair), -0.3);
  if (o.band) b.box(0, 1.71, 0, 0.33, 0.045, 0.33, INK.plaster);
  if (o.cross) b.box(0, 1.17, 0.15, 0.02, 0.13, 0.02, INK.gold).box(0, 1.23, 0.15, 0.075, 0.02, 0.02, INK.gold);
  if (o.kasa) b.cyl(0, 1.74, 0, 0.42, 0, 0.2, 10, INK.straw);
  if (o.jingasa) b.cyl(0, 1.73, 0, 0.36, 0.03, 0.19, 10, INK.lacquer).box(0, 1.79, 0.235, 0.08, 0.07, 0.02, INK.gold);
  if (o.helmet) { b.blob(0, 1.75, 0, 0.2, INK.lacquer, 0.85, 0.02).cyl(0, 1.56, -0.03, 0.29, 0.2, 0.17, 9, o.armour); for (const s of [-1, 1]) b.at(s * 0.07, 1.85, 0.17, 0, () => b.box(0, 0, 0, 0.045, 0.32, 0.02, INK.gold, 0.3), 0, -s * 0.55); }
  if (o.sword) b.at(-0.25, 0.9, -0.04, 0, () => b.box(0, 0, -0.18, 0.045, 0.055, 0.95, INK.lacquer).box(0, 0, 0.38, 0.04, 0.05, 0.24, INK.goldPale), 0.25);
  const leg = new Mesher(3); leg.vary = 0.03;
  if (o.west) leg.box(0, -0.42, 0, 0.17, 0.44, 0.19, o.legs, 1.1).box(0, -0.72, 0, 0.12, 0.32, 0.13, INK.plaster).box(0, -0.8, 0.04, 0.13, 0.1, 0.25, INK.lacquer);
  else leg.box(0, -0.72, 0, 0.13, 0.74, 0.15, o.legs, 1.15).box(0, -0.8, 0.04, 0.12, 0.08, 0.23, INK.straw);
  const arm = new Mesher(4); arm.vary = 0.03;
  arm.box(0, -0.34, 0, o.west ? 0.12 : 0.17, 0.38, o.west ? 0.13 : 0.19, o.coat || o.robe, 0.85).box(0, -0.56, 0, 0.085, 0.24, 0.09, skin);
  const prop = new Mesher(5);
  if (o.spear) prop.cyl(0, -1.15, 0.05, 0.022, 0.022, 2.5, 5, INK.timber).cyl(0, 1.35, 0.05, 0.04, 0, 0.3, 4, 0xcfd3d4);
  return (shared[kind] = { body: b.geometry(), leg: leg.geometry(), arm: arm.geometry(), prop: o.spear ? prop.geometry() : null, size: o.size || 1, skirt: o.skirt });
}

export class Person {
  constructor(kind, x, z, ry = 0) {
    this.kind = kind; this.x = x; this.z = z; this.ry = ry; this.speed = 0; this.phase = Math.random() * 6; this.crouch = 0; this.down = 0; this.swim = 0;
    const p = parts(kind), g = (this.group = new THREE.Group());
    this.body = new THREE.Group(); g.add(this.body); g.scale.setScalar(p.size);
    const m = (geo, par, X, Y) => { const k = new THREE.Mesh(geo, solid); k.castShadow = true; k.position.set(X, Y, 0); par.add(k); return k; };
    m(p.body, this.body, 0, 0);
    this.legs = [-1, 1].map((s) => m(p.leg, g, s * 0.11, 0.8)); if (p.skirt) this.legs.forEach((l) => l.scale.set(0.8, 1, 0.8));
    this.arms = [-1, 1].map((s) => m(p.arm, this.body, s * 0.29, 1.4));
    if (p.prop) this.spear = m(p.prop, this.arms[1], 0, -0.5);
    this.y = groundAt(x, z, 1e9); this.pose(0);
  }
  pose(dt) {
    const v = this.speed, w = clamp(v / 3); this.phase += dt * (3.2 + v * 1.75) * (v > 0.1 ? 1 : 0);
    const s = Math.sin(this.phase) * lerp(0, v > 4 ? 0.95 : 0.6, w), idle = Math.sin(performance.now() * 0.0016 + this.x) * 0.02, c = this.crouch;
    this.group.position.set(this.x, this.y - c * 0.3 + Math.abs(Math.cos(this.phase)) * 0.05 * w, this.z); this.group.rotation.set(0, this.ry, 0);
    this.body.rotation.x = c * 0.55 + (v > 4 ? 0.22 : 0.04) * w; this.body.position.set(0, 0, -c * 0.32);
    this.legs[0].rotation.x = s - c * 0.5; this.legs[1].rotation.x = -s - c * 0.15;
    this.arms[0].rotation.x = -s * 0.8 + idle - c * 0.4 + (this.talking ? -0.5 + Math.sin(performance.now() * 0.006) * 0.25 : 0); this.arms[1].rotation.x = this.spear ? -0.55 : s * 0.8 - idle - c * 0.4;
    if (this.spear) this.spear.rotation.x = this.alarm ? 1.9 : 0.55 - this.body.rotation.x; this.arms[0].rotation.z = -0.1; this.arms[1].rotation.z = 0.1;
    if (this.swim) { this.group.rotation.x = 1.15 * this.swim; this.arms[0].rotation.x = -2.6 + s; this.arms[1].rotation.x = -2.6 - s; }
    if (this.down) { this.group.rotation.x = -1.5 * this.down; this.group.position.y += 0.18 * this.down; }
  }
  face(x, z, dt, rate = 7) { this.ry += angDiff(this.ry, Math.atan2(x - this.x, z - this.z)) * (1 - Math.exp(-rate * dt)); }
  walk(tx, tz, v, dt) {
    const d = Math.hypot(tx - this.x, tz - this.z); if (d < 0.35) { this.speed = 0; return true; }
    this.face(tx, tz, dt); const px = this.x, pz = this.z, go = Math.min(v * dt, d);
    this.x += Math.sin(this.ry) * go; this.z += Math.cos(this.ry) * go; resolve(this, 0.34, this.y);
    this.speed = v; this.stuck = Math.hypot(this.x - px, this.z - pz) < go * 0.35 ? (this.stuck || 0) + dt : 0;
    this.y = damp(this.y, Math.max(groundAt(this.x, this.z, this.y + 0.5), -0.6), 14, dt);
    return false;
  }
}

// The straw hat and rain cape that let a tall foreigner pass at a distance.
export function strawDisguise() {
  const m = new Mesher(9);
  m.cyl(0, 1.72, 0, 0.5, 0.02, 0.27, 11, INK.straw).cyl(0, 0.62, -0.01, 0.46, 0.23, 0.86, 10, 0xb8974f);
  for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.28; m.at(Math.sin(a) * 0.42, 0.45, Math.cos(a) * 0.42, a, () => m.box(0, 0, 0, 0.12, 0.3, 0.02, 0xa98743, 1.4, 1)); }
  return m.mesh(twoSided);
}

// ---------------------------------------------------------------- watchmen
export class Guard extends Person {
  constructor(kind, route, opt = {}) {
    super(kind, route[0][0], route[0][1], opt.ry || 0);
    Object.assign(this, { route, i: 0, wait: 1 + Math.random() * 2, state: 'patrol', sus: 0, homeRy: opt.ry || 0, guard: true, hailed: -99, lost: 0, r: rng(route[0][0] * 31 + route[0][1]) });
  }
  tell(x, z) { if (this.state === 'patrol' || this.state === 'look') { this.state = 'look'; this.goal = { x, z }; this.wait = 2.6; this.sus = Math.max(this.sus, 0.3); } }
  update(dt, g) {
    if (this.state === 'down') { this.speed = 0; this.down = damp(this.down, 1, 6, dt); this.sus = 0; this.pose(dt); return; }
    const p = g.player, dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz);
    const strict = inZone(p.x, p.z) || g.wanted > 0;
    let rate = 0;
    if (g.canBeSeen && d < 32) {
      const alarm = this.state === 'chase';
      rate = noticeRate({ dx, dz, facing: this.ry, night: g.night, crouch: p.crouch > 0.5, hidden: p.crouch > 0.5 && inCover(p.x, p.z), disguise: p.disguise && !alarm, alarm });
      if (rate > 0 && !clearView(this.x, this.y + 1.6, this.z, p.x, p.y + (p.crouch > 0.5 ? 0.8 : 1.4), p.z)) rate = 0;
      if (!strict && !alarm) rate *= p.crouch > 0.5 || p.speed > 4 ? 0.5 : 0; // on the open road a stranger is only stared at
      if (p.passUntil > g.time) rate *= 0.12;
    }
    this.sees = rate > 0;
    this.sus = clamp(this.sus + (rate > 0 ? rate * dt : -dt * (this.state === 'patrol' ? 0.28 : 0.12)), 0, 1);
    this.alarm = this.state === 'chase';
    if (this.state !== 'chase' && this.sus >= 1) {
      if (p.disguise && g.time - this.hailed > 45 && d > 2 && g.wanted <= 0) { this.hailed = g.time; g.hail(this); }
      else this.raise(g);
    }
    if (this.state === 'patrol') {
      if (this.sus > 0.45) { this.speed = 0; this.face(p.x, p.z, dt, 4); if (this.sus > 0.7) this.tell(p.x, p.z); }
      else if (this.route.length > 1) {
        if (this.wait > 0) { this.wait -= dt; this.speed = 0; if (this.wait > 0.8) this.ry += Math.sin(g.time * 0.9 + this.i) * dt * 0.5; }
        else if (this.walk(this.route[this.i][0], this.route[this.i][1], 1.45, dt) || this.stuck > 2) { this.i = (this.i + 1) % this.route.length; this.wait = 1.5 + this.r() * 3; this.stuck = 0; }
      } else if (Math.hypot(this.x - this.route[0][0], this.z - this.route[0][1]) > 0.5) this.walk(this.route[0][0], this.route[0][1], 1.45, dt);
      else { this.speed = 0; this.ry += angDiff(this.ry, this.homeRy + Math.sin(g.time * 0.35 + this.route[0][0]) * 0.75) * dt * 1.5; }
    } else if (this.state === 'look') {
      if (this.walk(this.goal.x, this.goal.z, 2.1, dt) || this.stuck > 1.2) { this.speed = 0; this.wait -= dt; this.ry += Math.sin(g.time * 2.2) * dt * 1.5; if (this.wait <= 0) this.state = 'patrol'; }
    } else if (this.state === 'chase') {
      if (rate > 0) { this.lost = 0; this.goal = { x: p.x, z: p.z }; } else this.lost += dt;
      g.wanted = Math.max(g.wanted, 4);
      if (this.stuck > 0.5) { this.ry += 1.1; this.x += Math.sin(this.ry) * dt * 4; this.z += Math.cos(this.ry) * dt * 4; resolve(this, 0.34, this.y); }
      const at = this.walk(this.goal.x, this.goal.z, 5.0, dt);
      if (d < 1.5 && Math.abs(this.y - p.y) < 1.6) { this.speed = 0; this.hit = (this.hit || 0) + dt; if (this.hit > 0.55) { this.hit = -0.6; g.hurt(this); } } else this.hit = 0;
      if (this.lost > 5 || (at && this.lost > 2.5)) { this.state = 'look'; this.sus = 0.6; this.wait = 5; this.lost = 0; }
    }
    this.pose(dt);
  }
  raise(g) { this.state = 'chase'; this.lost = 0; this.goal = { x: g.player.x, z: g.player.z }; g.alarm(this); }
}
