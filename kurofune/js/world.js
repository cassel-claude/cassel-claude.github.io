// The visible bay: ground, water, sky, woods, buildings, and the collision shapes that match them.
import * as THREE from '../vendor/three.module.min.js';
import { GRID, PLACES, heights, height, slope, roadDist, shoreFrom } from './terrain.js';
import { Mesher, INK, solid, glow } from './mesher.js';
import { clamp, lerp, smooth, rng, noise, fbm } from './util.js';

export const P = PLACES;
export const boxes = [];    // {x,z,hw,hd,ry,y0,y1}
export const rounds = [];   // {x,z,r,y1}
export const decks = [];    // walkable platforms {x,z,hw,hd,ry,y}
export const cover = [];    // tall grass {x,z,r}
export const lamps = [];    // {x,y,z}
export const zones = [      // places where a stranger is unwelcome
  { x: P.castle.x, z: P.castle.z, hw: 41, hd: 37, name: 'castle' },
  { x: P.camp.x, z: P.camp.z, hw: 21, hd: 19, name: 'camp' },
  { x: 222, z: 312, hw: 21, hd: 19, name: 'mission' },
];
export const inZone = (x, z) => zones.find((k) => Math.abs(x - k.x) < k.hw && Math.abs(z - k.z) < k.hd);

const vShore = shoreFrom(-130, -20, 1), cShore = shoreFrom(240, -20, 1), mShore = shoreFrom(190, 296, -1);
export const PIERS = {
  village: { name: 'Isohama', x: -130, z0: vShore - 9, z1: vShore + 34, ship: { x: -120.5, z: vShore + 24, h: 0 }, land: { x: -130, z: vShore + 6 } },
  camp: { name: 'Watch camp cove', x: 240, z0: cShore - 9, z1: cShore + 26, ship: { x: 249, z: cShore + 17, h: 0 }, land: { x: 240, z: cShore + 2 } },
  mission: { name: 'Mission island', x: 190, z0: mShore - 34, z1: mShore + 9, ship: { x: 180.5, z: mShore - 23, h: Math.PI }, land: { x: 190, z: mShore - 5 } },
};
export const BLACK_SHIP = { x: 204, z: mShore - 28 };
for (const p of Object.values(PIERS)) decks.push({ x: p.x, z: (p.z0 + p.z1) / 2, hw: 1.9, hd: (p.z1 - p.z0) / 2, ry: 0, y: 1.5 });

const block = (x, z, w, d, y0, y1, ry = 0) => boxes.push({ x, z, hw: w / 2, hd: d / 2, ry, y0, y1 });
export const groundAt = (x, z, y = 1e9) => {
  let g = height(x, z);
  for (const d of decks) {
    const dx = x - d.x, dz = z - d.z;
    if (Math.abs(dx) < d.hw && Math.abs(dz) < d.hd && d.y > g && y + 0.9 >= d.y) g = d.y;
  }
  return g;
};
export const inCover = (x, z) => cover.some((c) => (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r);

// Slide a body of radius r out of anything solid.
export function resolve(p, r, y) {
  for (const b of boxes) {
    if (y > b.y1 - 0.3 || y + 1.6 < b.y0) continue;
    const dx = p.x - b.x, dz = p.z - b.z;
    if (Math.abs(dx) > b.hw + b.hd + r || Math.abs(dz) > b.hw + b.hd + r) continue;
    const c = Math.cos(b.ry), s = Math.sin(b.ry), lx = dx * c - dz * s, lz = dx * s + dz * c;
    const ox = b.hw + r - Math.abs(lx), oz = b.hd + r - Math.abs(lz);
    if (ox <= 0 || oz <= 0) continue;
    const nx = ox < oz ? lx + Math.sign(lx || 1) * ox : lx, nz = ox < oz ? lz : lz + Math.sign(lz || 1) * oz;
    p.x = b.x + nx * c + nz * s; p.z = b.z - nx * s + nz * c;
  }
  for (const o of near(p.x, p.z)) {
    const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = o.r + r;
    if (d < m && d > 1e-5) { p.x = o.x + (dx / d) * m; p.z = o.z + (dz / d) * m; }
  }
}
const cells = new Map(), key = (x, z) => ((x + 600) >> 4) * 1000 + ((z + 600) >> 4);
function addRound(o) { rounds.push(o); const k = key(o.x, o.z); cells.has(k) ? cells.get(k).push(o) : cells.set(k, [o]); }
function* near(x, z) { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const c = cells.get(key(x + i * 16, z + j * 16)); if (c) yield* c; } }

// True when nothing solid stands between two points.
export function clearView(ax, ay, az, bx, by, bz) {
  for (const b of boxes) {
    const c = Math.cos(b.ry), s = Math.sin(b.ry);
    const x0 = (ax - b.x) * c - (az - b.z) * s, z0 = (ax - b.x) * s + (az - b.z) * c;
    const x1 = (bx - b.x) * c - (bz - b.z) * s, z1 = (bx - b.x) * s + (bz - b.z) * c;
    let t0 = 0, t1 = 1;
    for (const [p, q, h] of [[x0, x1, b.hw], [z0, z1, b.hd], [ay, by, 0]]) {
      const lo = h ? -h : b.y0, hi = h ? h : b.y1, d = q - p;
      if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) { t0 = 2; break; } continue; }
      const u = (lo - p) / d, v = (hi - p) / d;
      t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
      if (t0 > t1) break;
    }
    if (t0 <= t1) return false;
  }
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 3);
  for (let i = 1; i < n; i++) { const t = i / n; if (height(lerp(ax, bx, t), lerp(az, bz, t)) > lerp(ay, by, t)) return false; }
  return true;
}

// ---------------------------------------------------------------- buildings
const st = new Mesher(7), gl = new Mesher(8);
const lamp = (x, y, z, s = 0.32) => { gl.box(x, y, z, s, s * 1.4, s, 0xffcf7a); st.box(x, y + s * 1.4, z, s * 1.5, 0.08, s * 1.5, INK.lacquer); lamps.push({ x, y: y + 0.2, z }); };

function farmhouse(x, z, ry, w = 8, d = 6) {
  const y = height(x, z);
  for (const m of [st, gl]) m.at(x, y, z, ry, () => {
    if (m === gl) { gl.box(-w * 0.22, 1.1, d / 2 + 0.02, 1.5, 1.1, 0.06, 0xf0d9a0); gl.box(w * 0.25, 1.1, -d / 2 - 0.02, 1.4, 1, 0.06, 0xf0d9a0); return; }
    st.box(0, -0.6, 0, w + 0.6, 1, d + 0.6, INK.stoneDark).box(0, 0.4, 0, w, 2.3, d, 0xb79a72);
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) st.box(sx * w / 2, 0.3, sz * d / 2, 0.24, 2.5, 0.24, INK.timberDark);
    st.box(w * 0.2, 0.4, d / 2 + 0.03, 1.5, 1.95, 0.08, INK.timberDark).box(0, 0.2, d / 2 + 0.8, w, 0.24, 1.5, INK.timber);
    st.roof(0, 2.6, 0, w, d, 3.5, INK.thatch, { over: 1.1, ridge: 0.42, lift: 0.05, curve: 0.95, steps: 3, cap: 0x7d6238 });
  });
  block(x, z, w + 0.4, d + 0.4, y - 1, y + 5, ry);
}
function storehouse(x, z, ry, w = 6, d = 5) {
  const y = height(x, z);
  st.at(x, y, z, ry, () => st.box(0, -0.6, 0, w + 0.5, 1.3, d + 0.5, INK.stone, 0.97).box(0, 0.7, 0, w, 3.2, d, INK.plaster)
    .box(0, 0.7, d / 2 + 0.04, 1.5, 2.1, 0.12, INK.timberDark).box(0, 2.2, 0, w + 0.08, 0.22, d + 0.08, INK.timberDark)
    .roof(0, 3.9, 0, w, d, 1.9, INK.tile, { over: 0.8, lift: 0.15 }));
  block(x, z, w + 0.3, d + 0.3, y - 1, y + 5, ry);
}
// Roof on posts, open sides, one back wall: readable from the third-person camera.
function pavilion(x, z, ry, w = 10, d = 7, col = INK.tile) {
  const y = height(x, z);
  st.at(x, y, z, ry, () => {
    st.box(0, -0.8, 0, w + 0.8, 0.98, d + 0.8, INK.timber);
    for (const sx of [-1, -0.34, 0.34, 1]) for (const sz of [-1, 1]) st.box(sx * w / 2, 0.1, sz * d / 2, 0.26, 3.9, 0.26, INK.timberDark);
    st.box(0, 0.1, -d / 2, w, 3.8, 0.16, INK.plaster).box(0, 0.8, -d / 2 + 0.1, w, 0.16, 0.06, INK.timberDark);
    st.roof(0, 4, 0, w, d, 2.4, col, { over: 1.3, lift: 0.4 });
  });
  const c = Math.cos(ry), s = Math.sin(ry);
  block(x - s * d / 2, z - c * d / 2, w, 0.4, y - 1, y + 4, ry);
  for (const sx of [-1, 1]) block(x + c * sx * w / 2 + s * d / 2, z - s * sx * w / 2 + c * d / 2, 0.4, 0.4, y - 1, y + 4, ry);
}
function wall(x0, z0, x1, z1, y, h = 3.2) {
  const len = Math.hypot(x1 - x0, z1 - z0), ry = -Math.atan2(z1 - z0, x1 - x0), x = (x0 + x1) / 2, z = (z0 + z1) / 2;
  st.at(x, y, z, ry, () => {
    st.box(0, -7, 0, len + 2.4, 7.5, 3.6, INK.stone, 1 - 1.6 / (len + 2.4), 0.45).box(0, 0.5, 0, len, h - 0.5, 0.7, INK.plaster).box(0, 0.5, 0, len + 0.05, 0.6, 0.76, INK.timberDark);
    st.roof(0, h, 0, len, 0.7, 0.75, INK.tile, { over: 0.45, ridge: 1, lift: 0, steps: 2 });
  });
  block(x, z, len, 1.1, y - 7, y + h + 0.5, ry);
}
function torii(x, z, ry, k = 1) {
  const y = height(x, z);
  st.at(x, y, z, ry, () => {
    for (const s of [-1, 1]) st.cyl(s * 1.9 * k, -0.5, 0, 0.24 * k, 0.19 * k, 4.6 * k, 7, INK.vermilion).cyl(s * 1.9 * k, -0.5, 0, 0.32 * k, 0.32 * k, 0.9 * k, 7, INK.lacquer);
    st.box(0, 3.2 * k, 0, 4.7 * k, 0.26 * k, 0.24 * k, INK.vermilion).box(0, 4.05 * k, 0, 5.6 * k, 0.3 * k, 0.34 * k, INK.vermilion, 1.05, 1).box(0, 4.35 * k, 0, 6 * k, 0.16 * k, 0.5 * k, INK.lacquer, 1.05, 1);
  });
  const c = Math.cos(ry), s = Math.sin(ry);
  for (const q of [-1.9 * k, 1.9 * k]) addRound({ x: x + c * q, z: z - s * q, r: 0.35 * k });
}
const stand = (x, z, h = 1.5) => { const y = height(x, z); st.box(x, y - 0.3, z, 0.14, h + 0.4, 0.14, INK.timberDark); lamp(x, y + h, z); };
const crates = (x, z, n, seed) => { const r = rng(seed); for (let i = 0; i < n; i++) { const a = x + (r() - 0.5) * 2.6, b = z + (r() - 0.5) * 2.6, s = 0.8 + r() * 0.5, y = height(a, b); st.box(a, y - 0.1, b, s, s, s, INK.timber); block(a, b, s, s, y - 0.5, y + s); } };
const bales = (x, z) => { const y = height(x, z); for (let i = 0; i < 5; i++) st.at(x + (i % 3) * 0.95 - 0.9, y + 0.42 + (i > 2 ? 0.75 : 0), z + (i > 2 ? 0.1 : 0), 0, () => st.cyl(0, -0.8, 0, 0.42, 0.42, 1.6, 7, INK.straw), Math.PI / 2); block(x, z, 3, 1.7, y - 0.5, y + 1.6); };
const campfire = (x, z) => { const y = height(x, z); for (let i = 0; i < 5; i++) st.at(x, y + 0.1, z, i * 1.3, () => st.box(0.3, 0, 0, 0.9, 0.16, 0.16, INK.timberDark)); gl.cyl(x, y + 0.1, z, 0.32, 0, 0.9, 5, 0xff9a3c).cyl(x + 0.12, y + 0.1, z + 0.1, 0.2, 0, 0.6, 5, 0xffd76a); lamps.push({ x, y: y + 0.9, z, fire: true }); };
export const fires = [];
const pier = (p) => {
  for (let z = p.z0; z < p.z1; z += 1.1) st.box(p.x, 1.32, z + 0.5, 3.8, 0.18, 1, INK.timber);
  for (let z = p.z0 + 1; z < p.z1; z += 5) for (const s of [-1.8, 1.8]) st.cyl(p.x + s, -7, z, 0.2, 0.17, 9.2, 6, INK.timberDark);
  for (const z of [p.z0 + 6, p.z1 - 2]) { st.box(p.x + 1.8, 1.5, z, 0.12, 1.5, 0.12, INK.timberDark); lamp(p.x + 1.8, 3, z); }
};
const banner = (x, z, col, h = 5) => { const y = height(x, z); st.box(x, y, z, 0.1, h, 0.1, INK.timberDark).box(x + 0.45, y + h - 2.8, z, 0.85, 2.7, 0.05, col).box(x + 0.45, y + h - 1.6, z, 0.5, 0.5, 0.08, INK.goldPale); };

function build() {
  Object.values(PIERS).forEach(pier);
  // Isohama
  const v = P.village;
  farmhouse(v.x - 24, v.z - 8, 0.5); farmhouse(v.x - 14, v.z - 28, 0.2); farmhouse(v.x + 16, v.z - 26, -0.3, 9, 6.5);
  farmhouse(v.x + 26, v.z - 4, -0.7); farmhouse(v.x - 30, v.z + 14, 0.9, 7, 5); farmhouse(v.x + 24, v.z + 18, -1.1, 7, 5);
  storehouse(v.x + 34, v.z - 22, -0.5); bales(v.x + 29, v.z - 15);
  pavilion(v.x, v.z - 15, 0, 9, 6, 0x6d5a3c);
  stand(v.x - 6, v.z - 7); stand(v.x + 6, v.z - 7); stand(v.x - 4, v.z + 24); stand(v.x + 15, v.z + 6);
  crates(v.x + 8, v.z + 27, 4, 3); crates(v.x - 13, v.z + 22, 3, 4);
  for (const [dx, dz] of [[-12, 30], [-18, 28], [14, 31]]) { const y = height(v.x + dx, v.z + dz); st.at(v.x + dx, y + 0.35, v.z + dz, 0.6 + dx, () => st.box(0, 0, 0, 1.3, 0.55, 5, INK.timber, 1.25, 1.12)); block(v.x + dx, v.z + dz, 1.5, 5, y - 1, y + 1, 0.6 + dx); }
  campfire(v.x + 5, v.z + 9); fires.push({ x: v.x + 5, z: v.z + 9 });
  // Net racks
  for (const dx of [-22, -17]) { const y = height(v.x + dx, v.z + 21); st.box(v.x + dx, y, v.z + 21, 0.12, 2, 0.12, INK.timberDark).box(v.x + dx + 4, y, v.z + 21, 0.12, 2, 0.12, INK.timberDark).box(v.x + dx + 2, y + 0.5, v.z + 21, 3.8, 1.3, 0.03, 0x7f8a7a); }
  // Shrine
  torii(-219, -91, 0.75); torii(-212, -85, 0.75, 0.85);
  pavilion(P.shrine.x - 2, P.shrine.z - 4, 0.6, 7, 5, INK.vermilion); stand(P.shrine.x - 6, P.shrine.z + 5); stand(P.shrine.x + 5, P.shrine.z - 2);
  // Teahouse and the oil merchant's camp
  pavilion(P.tea.x - 1, P.tea.z - 5, 0.15, 7, 5, INK.thatch); stand(P.tea.x + 5, P.tea.z - 1); crates(P.tea.x - 6, P.tea.z + 1, 2, 9);
  const s = P.sakuma; campfire(s.x, s.z); fires.push({ x: s.x, z: s.z });
  st.at(s.x - 4, height(s.x - 4, s.z - 5), s.z - 5, 0.5, () => st.box(0, 0.7, 0, 1.9, 0.9, 3.2, INK.timber).cyl(1.05, 0.05, 0.7, 0, 0, 0, 3, 0).box(-1.05, 0, 0, 0.14, 1.3, 1.3, INK.timberDark).box(1.05, 0, 0, 0.14, 1.3, 1.3, INK.timberDark).cyl(0, 1.6, -0.8, 0.45, 0.45, 0.9, 8, 0x7a5a34).cyl(0, 1.6, 0.4, 0.45, 0.45, 0.9, 8, 0x7a5a34));
  block(s.x - 4, s.z - 5, 2.4, 3.4, 5, 12, 0.5);
  // Kurosaki castle
  const c = P.castle, y = c.h, L = c.x - 40, R = c.x + 40, T = c.z - 36, B = c.z + 36;
  wall(L, B, c.x - 5, B, y); wall(c.x + 5, B, R, B, y); wall(R, B, R, T, y); wall(R, T, L, T, y);
  wall(L, T, L, c.z - 12, y); wall(L, c.z - 6.5, L, B, y); // the fallen stretch: a quiet way in on the west side
  for (let i = 0; i < 9; i++) st.blob(L + (i % 3) * 1.6 - 1.8, y - 0.4, c.z - 11.5 + (i * 0.63), 0.75, INK.stoneDark, 0.6);
  for (const q of [-5.8, 5.8]) { st.box(c.x + q, y - 4, B, 2.4, 9.4, 3, INK.timberDark); block(c.x + q, B, 2.6, 3.2, y - 4, y + 6); }
  st.box(c.x, y + 4.2, B, 10, 2.6, 4, INK.plaster).box(c.x, y + 4.1, B, 10.2, 0.3, 4.2, INK.timberDark).roof(c.x, y + 6.8, B, 10, 4, 2, INK.tile, { over: 1.2 });
  for (const q of [-3, 0, 3]) gl.box(c.x + q, y + 5.2, B + 2.02, 1, 0.8, 0.06, 0xf0d9a0);
  stand(c.x - 8.5, B + 4); stand(c.x + 8.5, B + 4);
  // Keep
  const K = { x: c.x + 10, z: c.z - 20 };
  st.box(K.x, y - 2, K.z, 27, 8, 23, INK.stone, 0.8, 0.77); block(K.x, K.z, 25, 21, y - 2, y + 30);
  let ky = y + 6;
  for (const [w, d, h] of [[20, 16.5, 4], [15.5, 12.5, 3.5], [11.5, 9, 3.2], [8, 6.5, 3]]) {
    st.box(K.x, ky, K.z, w, h, d, INK.plaster).box(K.x, ky, K.z, w + 0.1, h * 0.38, d + 0.1, INK.lacquer);
    for (let q = -w / 2 + 1.6; q < w / 2 - 1; q += 2.4) { gl.box(K.x + q, ky + h * 0.5, K.z + d / 2 + 0.03, 1, h * 0.28, 0.06, 0xf0d9a0); gl.box(K.x + q, ky + h * 0.5, K.z - d / 2 - 0.03, 1, h * 0.28, 0.06, 0xf0d9a0); }
    st.roof(K.x, ky + h, K.z, w, d, 2.1, INK.tile, { over: 1.5, ridge: 0.6, lift: 0.55 }); ky += h + 1.25;
  }
  st.box(K.x - 2.6, ky + 0.8, K.z, 0.25, 1.1, 0.4, INK.gold, 0.4).box(K.x + 2.6, ky + 0.8, K.z, 0.25, 1.1, 0.4, INK.gold, 0.4);
  pavilion(c.x - 22, c.z - 22, 0.0, 12, 8); // records hall, where the letter is
  st.box(c.x - 24, y, c.z - 24.4, 1.8, 0.75, 0.9, INK.lacquer).box(c.x - 24, y + 0.75, c.z - 24.4, 1.4, 0.35, 0.6, INK.gold); block(c.x - 24, c.z - 24.4, 1.9, 1, y - 1, y + 1.1);
  lamp(c.x - 19, y + 0.2, c.z - 24);
  storehouse(c.x + 27, c.z + 16, -Math.PI / 2, 9, 6); storehouse(c.x + 27, c.z + 3, -Math.PI / 2, 9, 6); storehouse(c.x - 28, c.z + 20, Math.PI / 2, 10, 6);
  crates(c.x + 12, c.z + 24, 5, 11); crates(c.x - 14, c.z + 8, 4, 12); crates(c.x + 5, c.z - 2, 4, 13); bales(c.x + 18, c.z + 10); bales(c.x - 20, c.z + 27);
  for (const [dx, dz] of [[-6, 20], [6, 20], [-12, -10], [-30, -8], [20, -4]]) stand(c.x + dx, c.z + dz);
  for (const dx of [-14, -11, 11, 14]) banner(c.x + dx, B + 5, INK.azurite);
  // Watch camp: curtains, tents, a fire to talk around
  const w = P.camp; campfire(w.x, w.z - 2);
  for (const [dx, dz, ry, len] of [[0, -14, 0, 24], [-15, -3, Math.PI / 2, 20], [15, -3, Math.PI / 2, 20]]) { st.at(w.x + dx, w.h, w.z + dz, ry, () => { st.box(0, 0, 0, len, 2.1, 0.08, INK.plaster).box(0, 1.2, 0, len + 0.02, 0.35, 0.12, INK.azurite); for (let q = -len / 2; q <= len / 2; q += 4) st.box(q, 0, 0, 0.14, 2.5, 0.14, INK.timberDark); }); block(w.x + dx, w.z + dz, len, 0.4, w.h - 1, w.h + 2.1, ry); }
  for (const [dx, dz] of [[-9, -9], [9, -9]]) { st.at(w.x + dx, w.h, w.z + dz, 0, () => st.roof(0, 0, 0, 4, 4, 2.7, INK.canvas, { over: 0.2, ridge: 0.7, lift: 0, curve: 1, steps: 1 })); block(w.x + dx, w.z + dz, 3.6, 3.6, w.h - 1, w.h + 2.4); }
  stand(w.x - 8, w.z + 9); stand(w.x + 8, w.z + 9); crates(w.x + 6, w.z + 4, 3, 21); crates(w.x - 7, w.z + 3, 4, 22); banner(w.x - 5, w.z + 13, INK.vermilion); banner(w.x + 5, w.z + 13, INK.vermilion);
  // Mission island: a church in Japanese timber with a cross, a press-house, a storehouse
  const m = P.mission, my = m.h;
  st.box(172, my - 0.8, 318, 13, 1.1, 21, INK.stone).box(172, my + 0.3, 318, 10.5, 5, 18.5, INK.plaster); block(172, 318, 11, 19, my - 1, my + 9);
  for (let q = -3; q <= 3; q++) for (const sx of [-1, 1]) st.box(172 + sx * 5.3, my + 0.3, 318 + q * 3, 0.26, 5, 0.26, INK.timberDark);
  st.roof(172, my + 5.3, 318, 10.5, 18.5, 4.6, INK.tile, { over: 1.4, ridge: 0.2, lift: 0.6 });
  st.box(172, my + 9.4, 318, 3, 2.4, 3, INK.plaster).roof(172, my + 11.8, 318, 3, 3, 1.8, INK.tile, { over: 0.7, ridge: 0.1 }).box(172, my + 13.4, 318, 0.2, 2.4, 0.2, INK.gold).box(172, my + 14.8, 318, 1.3, 0.2, 0.2, INK.gold);
  st.box(172, my + 0.3, 308.7, 2.6, 3.4, 0.2, INK.timberDark); gl.cyl(172, my + 4.2, 308.65, 0.01, 0, 0, 3, 0).box(172, my + 4, 308.68, 1.2, 1.2, 0.08, 0xffd98a);
  pavilion(228, 322, 0, 12, 8); st.box(230, my, 319.6, 1.8, 0.8, 0.9, INK.timberDark).box(230, my + 0.8, 319.6, 1.2, 0.3, 0.7, INK.vermilion); block(230, 319.6, 1.9, 1, my - 1, my + 1.1); lamp(226, my + 0.2, 319.8);
  storehouse(214, 326, 0, 8, 6); storehouse(234, 304, -1.57, 8, 6);
  for (const [x, z, n, k] of [[212, 306, 4, 31], [222, 300, 3, 32], [218, 316, 3, 33], [184, 262, 4, 34], [197, 258, 3, 35]]) crates(x, z, n, k);
  stand(184, 296); stand(196, 280); stand(214, 300); stand(222, 310); stand(206, 318);
}
build();

// Tall pampas grass: where to disappear.
[[-206, -6, 6], [-182, -22, 6], [-162, -60, 6], [-104, -80, 5], [-60, -54, 6], [-20, -70, 6], [14, -104, 6], [40, -112, 6], [96, -110, 6], [22, -140, 5], [21, -166, 5], [20, -180, 5.5], [38, -186, 4.5],
  [46, -158, 5], [36, -166, 4], [64, -150, 4.5], [52, -178, 4], [92, -146, 4.5], [84, -160, 3.5], [70, -174, 3.2], [140, -74, 6], [186, -46, 6], [206, -48, 6], [218, -24, 5], [228, -20, 4.6], [252, -18, 5], [262, -36, 5], [236, -45, 2.6],
  [206, 292, 5], [204, 308, 4.5], [216, 296, 4], [226, 312, 3.6], [238, 314, 4.5], [208, 334, 5], [222, 334, 5], [180, 282, 5], [158, 300, 6]].forEach(([x, z, r]) => cover.push({ x, z, r }));

// ---------------------------------------------------------------- sky and light
const hex = (h) => new THREE.Color(h);
const SKY = [ // hour, zenith, horizon, sun colour, sun strength, ambient strength, night
  [0, 0x0c1a33, 0x20375a, 0x9fbdea, 1.15, 1.0, 1], [4.6, 0x12233f, 0x3a4a68, 0x9fbdea, 1.05, 1.0, 1], [6, 0x4a7391, 0xf0c77e, 0xffc98a, 1.7, 1.0, 0.15],
  [8.5, 0x3f82a8, 0xe9e0bd, 0xfff0d2, 2.7, 1.35, 0], [15, 0x3a7ca5, 0xe6dfc0, 0xfff0d2, 2.7, 1.35, 0], [17.6, 0x3e6485, 0xf2b765, 0xffb469, 2.0, 1.05, 0.1],
  [19, 0x23365a, 0x9a6a62, 0xd98f80, 0.95, 0.95, 0.7], [20.2, 0x0c1a33, 0x20375a, 0x9fbdea, 1.15, 1.0, 1], [24, 0x0c1a33, 0x20375a, 0x9fbdea, 1.15, 1.0, 1],
].map((k) => k.map((v, i) => (i > 0 && i < 4 ? hex(v) : v)));

const noiseGLSL = `
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
// wraps in x, so the sky has no seam where the angle rolls over
float nw(vec2 p,float w){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=mod(i.x,w),b=mod(i.x+1.,w);return mix(mix(hs(vec2(a,i.y)),hs(vec2(b,i.y)),f.x),mix(hs(vec2(a,i.y+1.)),hs(vec2(b,i.y+1.)),f.x),f.y);}
float fw(vec2 p,float w){return .5*nw(p,w)+.3*nw(p*2.+vec2(0.,7.),w*2.)+.2*nw(p*4.+vec2(0.,3.),w*4.);}
float fb(vec2 p){return .5*ns(p)+.3*ns(p*2.1+7.)+.2*ns(p*4.3+3.);}`;

export const env = { zen: hex(0), hor: hex(0), sunCol: hex(0), night: 0, storm: 0, sunDir: new THREE.Vector3(0, 1, 0) };

export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { zen: { value: env.zen }, hor: { value: env.hor }, sun: { value: env.sunDir }, sc: { value: env.sunCol }, night: { value: 0 }, storm: { value: 0 }, t: { value: 0 }, far: { value: 1 } },
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 zen,hor,sun,sc;uniform float night,storm,t,far;${noiseGLSL}
    void main(){vec3 v=normalize(d);float e=v.y;vec3 c=mix(hor,zen,smoothstep(0.,.42,e));
      float a=atan(v.x,-v.z);
      // drifting cloud bands with hard lower edges, as on gold-leaf screens
      float cl=fw(vec2(a/6.28318*16.+t*.006,e*13.),16.);float band=smoothstep(.5,.56,cl)*smoothstep(.02,.07,e)*(1.-smoothstep(.2,.42,e));
      vec3 gold=mix(vec3(.95,.72,.33),vec3(.98,.93,.8),smoothstep(.05,.3,e));
      c=mix(c,mix(gold*(.35+.75*length(sc)*.6),vec3(.14,.2,.33),night),band*.62*(1.-storm*.6));
      float s=dot(v,sun);float disc=smoothstep(.9988,.9992,s);
      c=mix(c,mix(vec3(1.,.42,.2),vec3(.96,.95,.86),max(night,smoothstep(.3,.6,sun.y))),disc*(1.-storm));
      c+=sc*pow(max(s,0.),24.)*.14*(1.-storm);
      vec2 g=vec2(a/6.28318*440.,e*110.);float st=step(.992,hs(floor(g)))*smoothstep(.45,.1,length(fract(g)-.5));
      c+=vec3(.9,.92,1.)*st*night*(1.-storm)*smoothstep(.1,.3,e);
      // far ranges to the north, sea to the south
      float n=smoothstep(-.75,.1,-v.z/length(v.xz));float r1=(.035+.11*fb(vec2(a*3.5+4.,1.)))*n*far,r2=(.02+.075*fb(vec2(a*6.+9.,2.)))*n*far;
      vec3 m1=mix(hor,zen*.9,.35),m2=mix(hor,zen*.7,.6);
      c=mix(c,m1,smoothstep(r1+.004,r1-.004,e)*step(-.02,e));c=mix(c,m2,smoothstep(r2+.003,r2-.003,e)*step(-.02,e));
      vec3 dark=mix(vec3(.05,.08,.11),vec3(.16,.2,.23),smoothstep(.5,.0,e)+.3*fw(vec2(a/6.28318*24.+t*.05,e*7.),24.));
      c=mix(c,dark,storm);gl_FragColor=vec4(c,1.);}` });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1100, 40, 24), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

export function setHour(h, out, storm = 0) {
  h = ((h % 24) + 24) % 24;
  let i = 0; while (SKY[i + 1][0] < h) i++;
  const a = SKY[i], b = SKY[i + 1], t = (h - a[0]) / (b[0] - a[0]);
  env.zen.lerpColors(a[1], b[1], t); env.hor.lerpColors(a[2], b[2], t); env.sunCol.lerpColors(a[3], b[3], t);
  env.night = lerp(a[6], b[6], t); env.storm = storm;
  const day = h > 5.4 && h < 18.8, ph = day ? (h - 5.4) / 13.4 : ((h + 24 - 18.8) % 24) / 10.6, el = Math.sin(ph * Math.PI);
  env.sunDir.set(Math.cos(ph * Math.PI) * 0.86, 0.1 + el * 0.85, 0.42).normalize();
  const dark = hex(0x2b383f);
  out.fog.color.copy(env.hor).lerp(env.zen, 0.22).lerp(dark, storm);
  out.sun.color.copy(env.sunCol).lerp(hex(0x9fb4c0), storm); out.sun.intensity = lerp(a[4], b[4], t) * (1 - storm * 0.72);
  out.hemi.color.copy(env.zen).lerp(hex(0xffffff), 0.55 * (1 - env.night)); out.hemi.groundColor.copy(env.hor).multiplyScalar(0.55); out.hemi.intensity = lerp(a[5], b[5], t) * (1 - storm * 0.35);
  glow.color.setScalar(lerp(0.75, 1.5, Math.max(env.night, storm)));
}

// ---------------------------------------------------------------- water
export function makeWater() {
  const N = GRID.n + 1, data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { data[i * 4] = clamp((heights[i] + 15) / 20) * 255; data[i * 4 + 3] = 255; }
  const tex = new THREE.DataTexture(data, N, N); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const mat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, amp: { value: 1 }, map: { value: tex }, hor: { value: env.hor }, zen: { value: env.zen }, sun: { value: env.sunDir }, sc: { value: env.sunCol }, night: { value: 0 }, storm: { value: 0 }, fogc: { value: hex(0) }, near: { value: 60 }, far: { value: 600 }, eye: { value: new THREE.Vector3() }, land: { value: 1 } },
    vertexShader: `uniform float t,amp;varying vec3 w;varying float hh;void main(){vec4 p=modelMatrix*vec4(position,1.);
      hh=.28*sin(p.x*.06+t*.9)+.22*sin(p.z*.08-t*1.1+p.x*.03)+.12*sin((p.x+p.z)*.17+t*1.7);p.y+=hh*amp;w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader: `uniform float t,amp,night,storm,near,far,land;uniform sampler2D map;uniform vec3 hor,zen,sun,sc,fogc,eye;varying vec3 w;varying float hh;${noiseGLSL}
    void main(){vec2 q=(w.xz-vec2(${GRID.x0}.,${GRID.z0}.))/${GRID.size}.;float inside=step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.);
      float bed=mix(-15.,texture2D(map,(q*${GRID.n}.+.5)/${N}.).r*20.-15.,inside*land);float dep=max(-bed,0.);
      float dist=length(w-eye);vec3 V=normalize(eye-w);
      vec2 p=w.xz;float n1=fb(p*.12+vec2(t*.12,-t*.08)),n2=fb(p*.4+vec2(-t*.25,t*.2));
      float fade=exp(-dist*.006);vec3 N=normalize(vec3((n1-.5)*.9*fade+(n2-.5)*.7*fade,1.,(n2-.5)*.9*fade+(n1-.5)*.6*fade));
      vec3 deep=mix(vec3(.035,.17,.31),vec3(.02,.06,.13),night),shal=mix(vec3(.16,.5,.5),vec3(.05,.16,.22),night);
      vec3 c=mix(shal,deep,smoothstep(.2,5.5,dep));c=mix(c,vec3(.05,.1,.13),storm*.8);
      // flat carved bands of lighter blue on the wave crests
      float crest=smoothstep(.12,.16,hh*.55+(n1-.5)*.8);c=mix(c,c*1.35+.02,crest*.55);
      float fr=pow(1.-max(dot(N,V),0.),4.);c=mix(c,mix(hor,zen,.35)*mix(1.,.45,storm),fr*.62);
      float sp=pow(max(dot(reflect(-sun,N),V),0.),90.);c+=sc*smoothstep(.25,.5,sp)*.55*(1.-storm);
      // print-style foam: two moving lines along the shore, broken caps offshore
      float e=dep+(n2-.5)*1.1;float l1=smoothstep(.55,.35,e),l2=smoothstep(.16,.05,abs(e-1.25-.45*sin(t*.7+n1*5.)));
      float cap=smoothstep(.74-.1*storm,.79-.1*storm,n2*.6+hh*amp*.22+n1*.35)*(.45+storm)*fade;
      vec3 fo=mix(vec3(.93,.93,.86),vec3(.42,.52,.62),night);fo=mix(fo,vec3(.62,.68,.7),storm);
      c=mix(c,fo,clamp(max(max(l1,l2*.75)*inside*land,cap),0.,1.));
      c=mix(c,fogc,smoothstep(near,far,dist));gl_FragColor=vec4(c,1.);}` });
  const g = new THREE.PlaneGeometry(2400, 2400, 220, 220); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false;
  return m;
}

// ---------------------------------------------------------------- ground
export function makeGround() {
  const g = new THREE.PlaneGeometry(GRID.size, GRID.size, GRID.n, GRID.n); g.rotateX(-Math.PI / 2);
  g.translate(GRID.x0 + GRID.size / 2, 0, GRID.z0 + GRID.size / 2);
  const p = g.attributes.position, col = new Float32Array(p.count * 3), c = hex(0);
  const sand = hex(0xd9c493), grass = hex(0x7f9455), dry = hex(0xb9a45c), wood = hex(0x4d6b48), rock = hex(0x87827a), earth = hex(0xa9875c), wet = hex(0x9c8a66), high = hex(0x6f7f74);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = heights[i]; p.setY(i, h);
    const n = fbm(x * 0.02 + 3, z * 0.02, 3), s = slope(x, z);
    c.copy(grass).lerp(dry, smooth(0.42, 0.62, n)).lerp(wood, smooth(0.52, 0.38, n) * smooth(4, 12, h) * 0.9);
    c.lerp(high, smooth(34, 60, h)).lerp(rock, smooth(0.62, 0.95, s)).lerp(sand, smooth(2.1, 1.3, h)).lerp(wet, smooth(0.5, -0.6, h));
    c.lerp(earth, smooth(4.6, 2, roadDist(x, z)) * 0.85);
    const v = P.village, k = P.castle;
    c.lerp(earth, 0.55 * smooth(26, 12, Math.hypot(x - v.x, z - v.z)));
    if (Math.abs(x - k.x) < 40 && Math.abs(z - k.z) < 36) c.lerp(hex(0xc7b48c), 0.7);
    const j = 0.94 + noise(x * 0.4, z * 0.4) * 0.12;
    col[i * 3] = c.r * j; col[i * 3 + 1] = c.g * j; col[i * 3 + 2] = c.b * j;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.receiveShadow = true;
  return m;
}

// ---------------------------------------------------------------- woods and grass
const sway = { value: 0 };
export const tickWind = (t) => { sway.value = t; };
function planted(geo, list, mat, shadow, scene, tile = 170) {
  const tiles = new Map();
  for (const o of list) { const k = Math.floor((o.x + 600) / tile) * 100 + Math.floor((o.z + 600) / tile); tiles.has(k) ? tiles.get(k).push(o) : tiles.set(k, [o]); }
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = hex(0);
  for (const l of tiles.values()) {
    const im = new THREE.InstancedMesh(geo, mat, l.length);
    l.forEach((o, i) => { im.setMatrixAt(i, M.compose(new THREE.Vector3(o.x, o.y, o.z), q.setFromAxisAngle(up, o.a), new THREE.Vector3(o.s, o.s * (o.k || 1), o.s))); im.setColorAt(i, c.setScalar(o.v || 1)); });
    im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
  }
}
export function plantAll(scene, dense = 1) {
  const r = rng(42), pine = [], cedar = [], maple = [], tuft = [], reeds = [], rocks = [];
  const free = (x, z, pad) => {
    if (roadDist(x, z) < 4 + pad || inCover(x, z)) return false;
    for (const k in P) { const p = P[k]; if (p.r && Math.hypot(x - p.x, z - p.z) < p.r * (k === 'castle' ? 0.98 : k === 'mission' ? 0.85 : 0.94) + pad) return false; }
    return Math.hypot(x - P.start.x, z - P.start.z) > 9;
  };
  for (let i = 0; i < 9000 * dense; i++) {
    const x = -510 + r() * 1020, z = -400 + r() * 880, h = height(x, z);
    if (h < 2.1 || h > 62 || slope(x, z) > 0.85) continue;
    const n = fbm(x * 0.02 + 3, z * 0.02, 3), wood = smooth(0.56, 0.4, n);
    if (r() > 0.1 + wood * 0.75 || !free(x, z, 0)) continue;
    const o = { x, z, y: h - 0.25, a: r() * 6.28, s: 0.8 + r() * 0.75, k: 0.9 + r() * 0.3, v: 0.85 + r() * 0.3 };
    const t = r(); (h < 9 && t < 0.62 ? pine : t < 0.2 ? maple : h > 22 || t < 0.68 ? cedar : pine).push(o);
    addRound({ x, z, r: 0.42 * o.s });
  }
  for (const [x, z] of [[46, -188], [100, -140], [36, -140], [94, -190], [-146, -52], [-113, -58], [160, 330], [200, 330], [-232, -114], [-214, -112]]) { maple.push({ x, z, y: height(x, z) - 0.2, a: x, s: 1.05, v: 1 }); addRound({ x, z, r: 0.45 }); }
  for (let i = 0; i < 260; i++) { const x = -500 + r() * 1000, z = -300 + r() * 820, h = height(x, z); if (h > -1.2 && h < 1.4 && r() < 0.75 && roadDist(x, z) > 6 && Math.abs(x + 130) > 40) { const s = 0.5 + r() * 1.5; rocks.push({ x, z, y: h, a: r() * 6, s, v: 0.8 + r() * 0.3 }); addRound({ x, z, r: s * 0.85 }); } }
  const p = new Mesher(2); p.at(0, 0, 0, 0, () => p.cyl(0, 0, 0, 0.34, 0.2, 3.4, 6, 0x6b4a35), 0, 0.12); // a leaning shore pine
  for (const [x, y, z, s] of [[-0.6, 3.6, 0, 1.75], [1, 4.4, 0.5, 1.35], [-1.2, 5.1, -0.4, 1.25], [-0.3, 6, 0.2, 1]]) p.blob(x, y, z, s, 0x3f6b4a, 0.42, 0.14);
  const e = new Mesher(3); e.cyl(0, 0, 0, 0.3, 0.16, 2.4, 6, 0x5b4031); for (let i = 0; i < 4; i++) e.cyl(0, 1.6 + i * 1.75, 0, 1.9 - i * 0.42, i === 3 ? 0 : 0.5, 2.5, 7, 0x35573f);
  const f = new Mesher(4); f.cyl(0, 0, 0, 0.3, 0.18, 2.6, 6, 0x55423a); for (const [x, y, z, s] of [[0, 3.7, 0, 1.7], [1.2, 3.2, 0.4, 1.1], [-1.1, 3.3, -0.5, 1.2], [0.2, 4.9, -0.3, 1.1]]) f.blob(x, y, z, s, y > 4 ? 0xd9652f : 0xc24a28, 0.72, 0.2);
  const k = new Mesher(5); k.blob(0, 0, 0, 1, INK.stoneDark, 0.75, 0.25);
  planted(p.geometry(), pine, solid, true, scene); planted(e.geometry(), cedar, solid, true, scene); planted(f.geometry(), maple, solid, true, scene); planted(k.geometry(), rocks, solid, true, scene);
  // grass
  for (const c of cover) { const n = c.r * c.r * 4.4 * Math.min(1, dense + 0.2); for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * c.r, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d; reeds.push({ x, z, y: height(x, z) - 0.05, a: r() * 6, s: 0.85 + r() * 0.4, v: 0.85 + r() * 0.3 }); } }
  for (let i = 0; i < 26000 * dense; i++) { const x = -330 + r() * 660, z = -260 + r() * 640, h = height(x, z); if (h > 2 && h < 30 && slope(x, z) < 0.7 && roadDist(x, z) > 2.5 && !inZone(x, z)) tuft.push({ x, z, y: h - 0.04, a: r() * 6, s: 0.7 + r() * 0.7, v: 0.8 + r() * 0.35 }); }
  const blade = (seed, n, h, w, c0, tip) => { const g = new Mesher(seed), V = (x, y, z) => new THREE.Vector3(x, y, z); for (let i = 0; i < n; i++) { const a = (i / n) * 6.28, R = 0.14 + (i % 3) * 0.09, l = h * (0.75 + 0.25 * ((i * 7) % 5) / 4); g.at(Math.cos(a) * R, 0, Math.sin(a) * R, a * 2.3, () => { g.tri(V(-w, 0, 0), V(w, 0, 0), V(0.16, l, 0.1), c0); if (tip && i % 2) g.tri(V(0.05, l * 0.8, 0.05), V(0.24, l * 0.84, 0.1), V(0.24, l * 1.18, 0.2), tip); }); } const q = g.geometry(), n2 = q.attributes.normal; for (let i = 0; i < n2.count; i++) n2.setXYZ(i, 0, 1, 0); return q; }; // lit like the ground they grow from
  const gm = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  gm.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'); s.uniforms.wind = sway; s.vertexShader = 'uniform float wind;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 o=instanceMatrix[3].xyz;transformed.x+=sin(wind*1.7+o.x*.35+o.z*.2)*.09*position.y*position.y;transformed.z+=sin(wind*1.3+o.z*.4)*.05*position.y*position.y;float near=length(cameraPosition.xz-o.xz);transformed.y*=mix(.22,1.,smoothstep(1.6,3.8,near));'); };
  planted(blade(11, 9, 1.75, 0.055, 0xb3a255, 0xf0e2bd), reeds, gm, false, scene, 90);
  planted(blade(12, 5, 0.42, 0.045, 0x97994f, 0), tuft, gm, false, scene, 110);
}

export function addBuildings(scene) {
  scene.add(st.mesh()); scene.add(new THREE.Mesh(gl.geometry(), glow));
}
