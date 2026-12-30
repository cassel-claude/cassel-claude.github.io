// Hulls, sails, sailing, and the lord's patrol boats.
import * as THREE from '../vendor/three.module.min.js';
import { Mesher, INK, solid, twoSided, glow } from './mesher.js';
import { angDiff, clamp, damp, lerp, smooth } from './util.js';
import { height, waveAt } from './terrain.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// Bow points to +z. Stations run stern to bow; each is a half-section from keel to rail.
function hull(m, L, B, H, { sheer = 0.9, top = 0x5a3d29, low = 0x2c211c, stripe = INK.gold, deck = 0x9b7a55, full = 0.72 } = {}) {
  const n = 12, S = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, z = (t - 0.5) * L, w = (B / 2) * (t < 0.3 ? lerp(0.68, 1, t / 0.3) : Math.pow(Math.max(0, 1 - Math.pow((t - 0.3) / 0.7, 2.6)), full)), rise = sheer * Math.pow(Math.abs(t - 0.42) * 2, 2);
    S.push([V(0, -H * 0.55 + (t > 0.85 ? (t - 0.85) * H * 2.6 : 0), z), V(w * 0.72, -H * 0.18, z), V(w, H * 0.22 + rise * 0.4, z), V(w * 1.02, H * 0.34 + rise * 0.6, z), V(w * 0.93, H * 0.62 + rise, z)]);
  }
  const cols = [low, low, stripe, top], f = (p) => V(-p.x, p.y, p.z);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const a = S[i], b = S[i + 1]; m.quad(a[k], b[k], b[k + 1], a[k + 1], cols[k]); m.quad(f(b[k]), f(a[k]), f(a[k + 1]), f(b[k + 1]), cols[k]); }
  for (let k = 0; k < 4; k++) m.quad(f(S[0][k]), S[0][k], S[0][k + 1], f(S[0][k + 1]), cols[k]);
  for (let i = 0; i < n; i++) { const y = -H * 0.2, a = S[i][4], b = S[i + 1][4]; m.quad(V(-a.x * 0.96, a.y + y, a.z), V(a.x * 0.96, a.y + y, a.z), V(b.x * 0.96, b.y + y, b.z), V(-b.x * 0.96, b.y + y, b.z), deck); }
}
function sail(m, x, y, z, w, h, belly, col, mark) {
  const n = 5, P = (i, j) => { const u = i / n, v = j / n; return V(x + (u - 0.5) * w * (1 - v * 0.14), y + v * h, z + Math.sin(u * Math.PI) * Math.sin(v * Math.PI * 0.85 + 0.25) * belly); };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) m.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), mark && ((i === 2 && j > 0 && j < 4) || (j === 2 && i > 0 && i < 4)) ? INK.vermilion : col);
}
const spar = (m, x, y, z, w, r = 0.09) => m.at(x, y, z, 0, () => m.cyl(0, -w / 2, 0, r, r, w, 5, INK.timber), 0, Math.PI / 2);

export function makeShip(kind) {
  const g = new THREE.Group(), m = new Mesher(17), s = new Mesher(18), l = new Mesher(19); m.vary = 0.06; s.vary = 0.02;
  let size;
  if (kind === 'zeevalk') { // a small Dutch trader, storm-worn
    hull(m, 19, 5.6, 4.2, { top: 0x7a4f2e, low: 0x2f2622, stripe: 0xb98a3c });
    m.box(0, 1.6, -7.2, 4.2, 1.9, 4.2, 0x6b4529, 0.9, 1).box(0, 3.4, -7.2, 4, 0.2, 4.4, 0x9b7a55).box(0, 1.9, 7, 1.9, 0.9, 2, 0x6b4529, 0.6, 0.9);
    m.cyl(0, 0, 1.6, 0.24, 0.13, 13, 7, INK.timber).cyl(0, 0, -4.6, 0.18, 0.1, 9.5, 7, INK.timber); m.at(0, 2.7, 8.4, 0, () => m.cyl(0, 0, 0, 0.13, 0.06, 5, 6, INK.timber), 1.1);
    m.box(0, 12.6, 1.6, 0.06, 1.4, 0.06, INK.timber); s.box(0.75, 13, 1.6, 1.4, 0.28, 0.03, 0xc8602a).box(0.75, 12.72, 1.6, 1.4, 0.28, 0.03, INK.plaster).box(0.75, 12.44, 1.6, 1.4, 0.28, 0.03, INK.azurite);
    for (const q of [-2.5, 0, 2.5]) for (const k of [-1, 1]) m.at(k * 2.75, 1.05, q, 0, () => m.cyl(0, 0, 0, 0.17, 0.14, 0.9, 6, 0x33373a), 0, -k * Math.PI / 2);
    spar(m, 0, 11.6, 1.75, 5.4); spar(m, 0, 4.4, 1.75, 6.6); spar(m, 0, 8.6, -4.5, 4.2);
    sail(s, 0, 4.5, 1.8, 6.4, 7, 1.7, INK.canvas); sail(s, 0, 4.6, -4.45, 4, 3.9, 1.1, INK.canvas); l.box(0, 4.2, -9.2, 0.45, 0.65, 0.45, 0xffcf7a); size = { L: 19, B: 5.6 };
  } else if (kind === 'nau') { // the great black ship from Macau
    hull(m, 44, 12.5, 10, { top: 0x2a2422, low: 0x1a1615, stripe: INK.gold, sheer: 2.4 });
    m.box(0, 5, -16, 10, 4.6, 11, 0x2a2422, 0.88, 1).box(0, 9.6, -17.6, 8, 3, 7.4, 0x33291f, 0.88, 1).box(0, 9.4, -16, 9.2, 0.3, 11.2, INK.gold).box(0, 12.6, -17.6, 7.2, 0.3, 7.6, INK.gold).box(0, 5.6, 16.5, 6.6, 3.4, 6.2, 0x2a2422, 0.85, 0.95).box(0, 9, 16.5, 5.8, 0.25, 6.2, INK.gold);
    m.cyl(0, 1, 2, 0.6, 0.3, 30, 8, INK.timber).cyl(0, 1, 14, 0.5, 0.25, 24, 8, INK.timber).cyl(0, 6, -13, 0.4, 0.2, 18, 8, INK.timber); m.at(0, 7.5, 19.5, 0, () => m.cyl(0, 0, 0, 0.32, 0.12, 11, 6, INK.timber), 1.05);
    for (const [z, y, w] of [[2, 28, 9], [2, 20, 13], [2, 11, 15], [14, 22, 8], [14, 14, 11]]) spar(m, 0, y, z + 0.4, w, 0.18);
    for (const [z, y, w] of [[2, 27.5, 9], [2, 19.5, 13], [14, 21.5, 8]]) for (let q = -w / 2 + 0.5; q < w / 2; q += 0.9) s.blob(q, y, z + 0.6, 0.42, INK.canvas, 0.8, 0.1, 0);
    sail(s, 0, 11, 2.4, 14, 8.4, 2.2, INK.canvas, true);
    for (let q = -9; q <= 9; q += 3) for (const k of [-1, 1]) m.box(k * 5.95, 1.7, q, 0.5, 0.8, 0.9, INK.vermilion);
    for (let q = -3; q <= 3; q += 1.5) l.box(q, 7, -21.6, 0.8, 1, 0.1, 0xffd98a); l.box(0, 14, -21.4, 0.9, 1.3, 0.9, 0xffcf7a); size = { L: 44, B: 12.5 };
  } else { // sekibune: fast, flat, shielded with planks
    hull(m, 14, 3.4, 2.4, { top: 0x7d5c3f, low: 0x47332a, stripe: INK.lacquer, sheer: 1.1, full: 0.5 });
    m.box(0, 1.1, -0.8, 3, 1.1, 7.4, 0x8a6847).box(0, 2.2, -0.8, 3.3, 0.14, 7.8, INK.timber).cyl(0, 1, 0.4, 0.13, 0.09, 6.6, 6, INK.timber); spar(m, 0, 7.2, 0.5, 3.4, 0.07);
    for (let q = -3.6; q <= 2; q += 1.4) for (const k of [-1, 1]) m.at(k * 1.7, 0.9, q, 0, () => m.box(0, -1.9, 0, 0.09, 2.2, 0.2, INK.timber), 0, k * 0.75);
    for (const z of [-3, -1.2, 1.4]) m.box(0.6 * Math.sign(z + 1.1), 2.3, z, 0.4, 1, 0.3, INK.azurite).blob(0.6 * Math.sign(z + 1.1), 3.5, z, 0.2, INK.lacquer, 0.8);
    sail(s, 0, 3, 0.6, 3.3, 4.1, 0.7, INK.plaster); s.box(0, 5, 1.32, 1, 1, 0.05, INK.azurite); l.box(0, 2.6, 4.6, 0.4, 0.6, 0.4, 0xffb050); size = { L: 14, B: 3.4 };
  }
  g.add(m.mesh(twoSided)); const sails = s.mesh(twoSided); g.add(sails); const lantern = new THREE.Mesh(l.geometry(), glow); g.add(lantern);
  return { g, sails, lantern, ...size };
}

export class Boat {
  constructor(kind, x, z, h) { Object.assign(this, makeShip(kind), { kind, x, z, h, v: 0, sail: 0, rud: 0, hull: 10, roll: 0, sink: 0, cool: 0 }); this.float(0, 1, 0); }
  float(t, amp, dt) { // ride the same waves the water shader draws
    const s = Math.sin(this.h), c = Math.cos(this.h), a = this.L * 0.36, w = (dx, dz) => waveAt(this.x + dx, this.z + dz, t) * amp;
    const f = w(s * a, c * a), b = w(-s * a, -c * a), l = w(c * this.B * 0.45, -s * this.B * 0.45), r = w(-c * this.B * 0.45, s * this.B * 0.45);
    this.roll = damp(this.roll, Math.atan2(l - r, this.B) * 0.8 - this.rud * this.v * 0.012, 3, dt || 1);
    this.g.position.set(this.x, (f + b) / 2 + 0.25 - this.sink * 7, this.z); this.g.rotation.set(-Math.atan2(f - b, a * 2) + this.sink * 0.5, this.h, this.roll + this.sink * 0.8, 'YXZ');
    if (this.kind === 'zeevalk') { this.sails.scale.y = damp(this.sails.scale.y, 1, 4, dt); this.sails.visible = true; }
  }
}
// Speed share available on a heading: dead upwind is almost nothing, a broad reach is best.
export function windShare(heading, windTo) {
  const off = Math.abs(angDiff(heading, windTo)); // 0 = wind dead astern
  return off < 0.4 ? 0.86 : off < 1.9 ? 1 : lerp(1, 0.16, smooth(1.9, 2.8, off));
}
export function sailStep(b, inp, wind, dt, storm = 0) {
  b.rud = damp(b.rud, inp.turn, 4, dt);
  const want = (b.sail / 3) * 13 * windShare(b.h, wind.to) * wind.force;
  b.v = damp(b.v, want, want > b.v ? 0.35 : 0.5, dt);
  b.h -= b.rud * dt * (0.13 + Math.min(Math.abs(b.v), 8) * 0.055);
  if (storm) b.h += Math.sin(performance.now() * 0.0006) * 0.05 * dt * storm;
  const nx = b.x + Math.sin(b.h) * b.v * dt, nz = b.z + Math.cos(b.h) * b.v * dt;
  let ground = false;
  for (const k of [0.5, 0.2, -0.35]) if (height(nx + Math.sin(b.h) * b.L * k, nz + Math.cos(b.h) * b.L * k) > -1.5) ground = true;
  if (ground) { // bounce off, then let the swell shoulder the bow round toward deep water
    const hard = Math.abs(b.v) > 4, e = 9, gx = height(b.x - e, b.z) - height(b.x + e, b.z), gz = height(b.x, b.z - e) - height(b.x, b.z + e), m = Math.hypot(gx, gz) || 1;
    b.v = hard ? -1.5 : Math.min(b.v, 0.8);
    b.x += (gx / m) * 4.5 * dt; b.z += (gz / m) * 4.5 * dt;
    b.h += clamp(angDiff(b.h, Math.atan2(gx, gz)), -1, 1) * 0.55 * dt;
    return hard ? 'crash' : 'scrape';
  }
  b.x = clamp(nx, -480, 480); b.z = clamp(nz, -200, 560);
  return b.x !== nx || b.z !== nz ? 'edge' : null;
}

export class Patrol extends Boat {
  constructor(route) { super('sekibune', route[0][0], route[0][1], 0); Object.assign(this, { route, i: 1, sus: 0, state: 'patrol', hull: 6, shot: 3 }); }
  update(dt, g) {
    if (this.hull <= 0) { this.sink = Math.min(1.4, this.sink + dt * 0.22); this.v *= 0.98; this.float(g.time, g.amp, dt); this.lantern.visible = false; if (this.sink >= 1.4) this.g.visible = false; return; }
    const b = g.ship, d = Math.hypot(b.x - this.x, b.z - this.z), out = g.mode === 'sail';
    const range = b.dark ? lerp(95, 34, g.night) : lerp(105, 95, g.night), front = Math.abs(angDiff(this.h, Math.atan2(b.x - this.x, b.z - this.z))) < 1.7;
    this.sees = out && d < range * (front ? 1 : 0.6) * (this.state === 'chase' ? 1.4 : 1);
    this.sus = clamp(this.sus + (this.sees ? dt * (0.12 + 0.6 * (1 - d / range)) : -dt * 0.09), 0, 1);
    if (this.state === 'patrol' && this.sus >= 1) { this.state = 'chase'; g.boatAlarm(this); }
    if (this.state === 'chase' && this.sus <= 0) this.state = 'patrol';
    let tx, tz, v = 4.2;
    if (this.state === 'chase') { // draw alongside and shoot
      const side = angDiff(b.h, Math.atan2(this.x - b.x, this.z - b.z)) > 0 ? 1 : -1; tx = b.x + Math.cos(b.h) * 24 * side + Math.sin(b.h) * 8; tz = b.z - Math.sin(b.h) * 24 * side + Math.cos(b.h) * 8; v = d > 60 ? 9.4 : 7.6;
      this.shot -= dt; if (d < 62 && this.shot <= 0) { this.shot = 3.4 + Math.random() * 1.6; g.arrows(this, d); }
    } else { [tx, tz] = this.route[this.i]; if (Math.hypot(tx - this.x, tz - this.z) < 12) this.i = (this.i + 1) % this.route.length; }
    let want = Math.atan2(tx - this.x, tz - this.z);
    for (const k of [18, 32]) if (height(this.x + Math.sin(this.h) * k, this.z + Math.cos(this.h) * k) > -1.4) want = this.h + (height(this.x + Math.sin(this.h + 0.9) * k, this.z + Math.cos(this.h + 0.9) * k) < height(this.x + Math.sin(this.h - 0.9) * k, this.z + Math.cos(this.h - 0.9) * k) ? 1.1 : -1.1);
    this.h += clamp(angDiff(this.h, want), -1, 1) * dt * 0.75; this.v = damp(this.v, v, 0.8, dt);
    const nx = this.x + Math.sin(this.h) * this.v * dt, nz = this.z + Math.cos(this.h) * this.v * dt;
    if (height(nx, nz) < -0.9 && Math.hypot(nx - b.x, nz - b.z) > 7) { this.x = nx; this.z = nz; } else this.h += dt * 1.2;
    this.float(g.time, g.amp, dt);
  }
}
