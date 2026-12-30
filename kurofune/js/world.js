// The built bay: houses, castle, mission, piers, and the collision shapes that match them.
import * as THREE from '../vendor/three.module.min.js';
import { PLACES, height, shoreFrom } from './terrain.js';
import { Mesher, INK, MAT, tint, solid, glow, lampGlow } from './mesher.js';
import { lerp, rng } from './util.js';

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
export function addRound(o) { rounds.push(o); const k = key(o.x, o.z); cells.has(k) ? cells.get(k).push(o) : cells.set(k, [o]); }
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
const V = (x, y, z) => new THREE.Vector3(x, y, z), st = new Mesher(7), gl = new Mesher(8), M = MAT;
const persimmon = tint(M.lacquer, 0xd9762c), iron = M.iron, paper = 0xffc67a;
const lamp = (x, y, z, s = 0.32) => { // paper lantern in a small wooden housing
  gl.box(x, y, z, s * 0.86, s * 1.3, s * 0.86, paper); for (const a of [-1, 1]) for (const b of [-1, 1]) st.box(x + a * s * 0.46, y - 0.03, z + b * s * 0.46, 0.035, s * 1.4, 0.035, M.beamDark);
  st.box(x, y - 0.05, z, s * 1.15, 0.05, s * 1.15, M.beamDark).box(x, y + s * 0.62, z, s * 0.98, 0.03, s * 0.98, M.beamDark).slopes(x, y + s * 1.33, z, s * 0.95, s * 0.95, 0.04, 0.04, s * 0.5, M.planksDark, { nx: 2, nt: 1, lift: 0.03, thick: 0.03 }); lamps.push({ x, y: y + 0.2, z });
};
const post = (x, y, z, h, w = 0.24, m = M.beam) => st.box(x, y, z, w, h, w, m);
const beamX = (x0, x1, y, z, h = 0.2, w = 0.2, m = M.beam) => st.box((x0 + x1) / 2, y, z, x1 - x0, h, w, m);
const beamZ = (z0, z1, y, x, h = 0.2, w = 0.2, m = M.beam) => st.box(x, y, (z0 + z1) / 2, w, h, z1 - z0, m);
const barrel = (x, y, z, r = 0.34, h = 0.8) => { st.tube([V(x, y, z), V(x, y + h * 0.5, z), V(x, y + h, z)], [r * 0.9, r, r * 0.94], 10, tint(M.beam, 0x8b6b4b)); for (const q of [0.14, 0.78]) st.tube([V(x, y + h * q, z), V(x, y + h * (q + 0.05), z)], r * 1.03, 10, M.bamboo, false); };
const logs = (x, y, z, w, n) => { const r = rng((x * 7 + z) | 0); for (let i = 0; i < n; i++) { const row = Math.floor(i / 6), q = i % 6; st.tube([V(x + (q - 2.5) * 0.17 + (row % 2) * 0.08, y + 0.09 + row * 0.15, z - w / 2), V(x + (q - 2.5) * 0.17 + (row % 2) * 0.08, y + 0.09 + row * 0.15, z + w / 2)], 0.075 + r() * 0.015, 6, tint(M.bark, 0x8d755c)); } };

function farmhouse(x, z, ry, w = 8, d = 6) {
  const y = height(x, z), W = w / 2, D = d / 2, r = rng((x * 13 + z * 7) | 0);
  st.at(x, y, z, ry, () => {
    st.box(0, -0.9, 0, w + 0.7, 1.15, d + 0.7, M.stoneDark, 0.985); for (let i = -2; i <= 2; i++) st.box(i * w * 0.22, 0.2, D + 1.25, 0.34, 0.2, 0.34, M.stoneDark, 0.9);
    st.box(0, 0.42, 0, w - 0.12, 2.35, d - 0.12, M.daub); // earth walls set back from the frame
    for (const sx of [-1, -0.5, 0, 0.5, 1]) for (const sz of [-1, 1]) post(sx * W, 0.22, sz * D, 2.75, 0.2);
    for (const sx of [-1, 1]) for (const q of [-0.34, 0.34]) post(sx * W, 0.22, q * d, 2.75, 0.18);
    for (const f of [-1, 1]) { beamX(-W - 0.3, W + 0.3, 2.68, f * D, 0.26, 0.24); beamX(-W, W, 0.36, f * D, 0.16, 0.22); beamX(-W, W, 2.18, f * D, 0.1, 0.22); beamZ(-D - 0.3, D + 0.3, 2.62, f * W, 0.26, 0.24); beamZ(-D, D, 0.36, f * W, 0.16, 0.22); beamZ(-D, D, 1.42, f * W, 0.09, 0.2); }
    for (const f of [-1, 1]) st.box(f * (W - 0.02), 0.42, 0, 0.06, 1, d - 0.2, M.planks); st.box(0, 0.42, -D + 0.02, w - 0.2, 1, 0.06, M.planks);
    // front: paper screens, a plank door, a veranda to sit on
    st.box(-W * 0.5, 0.44, D + 0.015, W * 0.96, 1.74, 0.03, tint(M.beamDark, 0x2d221b)); st.pane(-W * 0.74, 0.48, D + 0.05, W * 0.45, 1.68, 0, 1); st.pane(-W * 0.26, 0.48, D + 0.08, W * 0.45, 1.68, 0, 1);
    st.box(W * 0.25, 0.46, D + 0.04, W * 0.47, 1.72, 0.07, M.planksDark); for (const q of [0.7, 1.3, 1.9]) st.box(W * 0.25, q, D + 0.09, W * 0.47, 0.07, 0.03, M.beamDark); st.box(W * 0.75, 0.46, D + 0.03, W * 0.44, 1.72, 0.05, M.planks);
    st.pane(W * 0.45, 1.1, -D - 0.02, 1.3, 0.95, Math.PI, 1);
    st.box(0, 0.26, D + 0.75, w + 0.1, 0.12, 1.35, M.deck); for (let i = 0; i <= 4; i++) post(-W + (i / 4) * w, 0, D + 1.32, 0.3, 0.14); for (const s of [-1, 1]) post(s * (W + 0.02), 0.2, D + 1.3, 2.35, 0.15); beamX(-W - 0.3, W + 0.3, 2.42, D + 1.3, 0.16, 0.16);
    st.thatched(0, 2.62, 0, w, d, 3.6, { over: 1.35, col: r() < 0.5 ? M.thatch : M.thatchOld });
    // things a household hangs up and stacks
    for (let k = 0; k < 5; k++) { const X = -W * 0.9 + k * 0.42; st.rod(V(X, 2.4, D + 1.3), V(X, 1.55, D + 1.3), 0.012, M.rope, 3); for (let q = 0; q < 5; q++) st.blob(X, 1.62 + q * 0.16, D + 1.3, 0.065, persimmon, 0.9, 0.06, 1); }
    barrel(W + 0.62, 0.1, D - 0.6); logs(-W - 0.62, 0, 0, 1.1, 21); st.rod(V(W * 0.9, 0.35, D + 1.1), V(W * 0.97, 2.2, D + 0.2), 0.025, M.bamboo, 5);
  });
  block(x, z, w + 0.4, d + 0.4, y - 1, y + 5, ry);
}
function storehouse(x, z, ry, w = 6, d = 5) {
  const y = height(x, z), W = w / 2, D = d / 2, black = tint(M.planksDark, 0x3a332f);
  st.at(x, y, z, ry, () => {
    st.box(0, -0.9, 0, w + 0.6, 1.65, d + 0.6, M.stone, 0.96).box(0, 0.75, 0, w, 3.3, d, M.plaster).box(0, 0.75, 0, w + 0.08, 1.15, d + 0.08, black).box(0, 1.9, 0, w + 0.14, 0.1, d + 0.14, M.beamDark).box(0, 3.72, 0, w + 0.3, 0.2, d + 0.3, M.plaster);
    st.box(0, 0.78, D + 0.06, 1.9, 2.45, 0.16, M.plaster).box(0, 0.8, D + 0.12, 1.5, 2.2, 0.12, M.planksDark); for (const q of [1.2, 1.9, 2.6]) st.box(0, q, D + 0.2, 1.5, 0.08, 0.03, iron); st.box(0.1, 1.75, D + 0.22, 0.16, 0.2, 0.06, iron).box(0, 0.5, D + 0.6, 1.9, 0.25, 0.8, M.stone).slopes(0, 3.25, D + 0.35, 1.25, 0.6, 1.1, 0.05, 0.4, M.tile, { nx: 3, nt: 2, lift: 0.04, thick: 0.08 });
    for (const s of [-1, 1]) st.box(s * W * 0.62, 2.7, D + 0.03, 0.6, 0.6, 0.08, tint(M.lacquer, 0x15110f)).box(s * W * 0.62, 2.98, D + 0.06, 0.64, 0.05, 0.05, M.plaster);
    st.tiled(0, 3.9, 0, w, d, 2.1, { over: 0.75, lift: 0.14 });
  });
  block(x, z, w + 0.3, d + 0.3, y - 1, y + 5, ry);
}
// Roof on posts, open sides, one back wall: readable from the third-person camera.
function pavilion(x, z, ry, w = 10, d = 7, kind = 'tile') {
  const y = height(x, z), W = w / 2, D = d / 2, red = kind === 'red', wood = red ? M.vermilion : M.beam;
  st.at(x, y, z, ry, () => {
    st.box(0, -0.9, 0, w + 1, 0.94, d + 1, M.stoneDark, 0.985).box(0, 0.02, 0, w + 0.7, 0.16, d + 0.7, M.deck);
    for (const sx of [-1, -0.34, 0.34, 1]) for (const sz of [-1, 1]) { st.box(sx * W, 0.02, sz * D, 0.46, 0.2, 0.46, M.stone, 0.85); post(sx * W, 0.18, sz * D, 3.75, 0.25, wood); st.box(sx * W, 3.45, sz * D, 0.85, 0.16, 0.22, wood).box(sx * W, 3.62, sz * D, 0.36, 0.14, 0.36, wood); }
    for (const f of [-1, 1]) { beamX(-W - 0.4, W + 0.4, 3.75, f * D, 0.28, 0.24, wood); beamX(-W - 0.2, W + 0.2, 3.1, f * D, 0.18, 0.14, wood); beamZ(-D - 0.4, D + 0.4, 3.72, f * W, 0.28, 0.24, wood); beamZ(-D, D, 3.1, f * W, 0.18, 0.14, wood); }
    st.box(0, 0.16, -D, w - 0.2, 3.6, 0.12, M.plaster).box(0, 0.16, -D + 0.08, w - 0.2, 0.95, 0.05, M.planks); beamX(-W, W, 1.1, -D + 0.09, 0.12, 0.08, wood); for (const q of [-0.67, 0, 0.67]) post(q * W, 0.16, -D + 0.06, 3.6, 0.14, wood);
    for (const s of [-1, 1]) { beamZ(-D, D * 0.55, 0.95, s * W, 0.09, 0.09, wood); beamZ(-D, D * 0.55, 0.55, s * W, 0.06, 0.06, wood); for (let q = -0.7; q <= 0.5; q += 0.3) post(s * W, 0.16, q * D, 0.8, 0.07, wood); }
    if (kind === 'thatch') st.thatched(0, 3.9, 0, w, d, 2.9, { over: 1.15, thick: 0.34, col: M.thatchOld }); else st.tiled(0, 3.98, 0, w, d, 2.7, { over: 1.35, lift: 0.42, wood, col: red ? tint(M.tile, 0x5c5a55) : M.tile });
    if (red) { st.tube([V(-1.5, 2.75, D + 0.1), V(-0.7, 2.45, D + 0.12), V(0, 2.62, D + 0.12), V(0.7, 2.45, D + 0.12), V(1.5, 2.75, D + 0.1)], [0.05, 0.12, 0.09, 0.12, 0.05], 8, M.rope); for (const q of [-0.7, 0, 0.7]) st.box(q, 1.95, D + 0.14, 0.17, 0.5, 0.02, tint(M.cloth, 0xf4efe2)); st.box(0, 0.18, D - 0.9, 1.2, 0.62, 0.55, M.planks).box(0, 0.8, D - 0.9, 1.36, 0.06, 0.7, M.beam); }
  });
  const c = Math.cos(ry), s = Math.sin(ry);
  block(x - s * d / 2, z - c * d / 2, w, 0.4, y - 1, y + 4, ry);
  for (const sx of [-1, 1]) block(x + c * sx * w / 2 + s * d / 2, z - s * sx * w / 2 + c * d / 2, 0.4, 0.4, y - 1, y + 4, ry);
}
function rampart(x, y, z, w, d, h, out, flare = 1.7) { // fitted stone, steep at the top and spreading at the foot
  const n = 5, P = (k, u, t) => { const e = out * Math.pow(1 - t, flare), W = w / 2 + e, D = d / 2 + e, Y = y + h * t; return k === 0 ? V(x + u * W, Y, z + D) : k === 1 ? V(x + W, Y, z - u * D) : k === 2 ? V(x - u * W, Y, z - D) : V(x - W, Y, z + u * D); };
  for (let k = 0; k < 4; k++) { const L = k % 2 ? d : w, m = Math.max(1, Math.round(L / 6)); st.smooth(() => { for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const a = (i / m) * 2 - 1, b = ((i + 1) / m) * 2 - 1, c = j / n, e = (j + 1) / n, q = M.stone.s, U = (u, t) => [u * L * 0.5 * q + k * 3, h * t * q * 1.06]; st.quad(P(k, a, c), P(k, b, c), P(k, b, e), P(k, a, e), M.stone, [U(a, c), U(b, c), U(b, e), U(a, e)]); } }); }
  st.quad(P(0, -1, 1), P(0, 1, 1), P(2, -1, 1), P(2, 1, 1), tint(M.daub, 0xb8a582));
}
function wall(x0, z0, x1, z1, y, h = 3.2) {
  const len = Math.hypot(x1 - x0, z1 - z0), ry = -Math.atan2(z1 - z0, x1 - x0), x = (x0 + x1) / 2, z = (z0 + z1) / 2;
  st.at(x, y, z, ry, () => {
    rampart(0, -7, 0, len + 1.4, 1.5, 7.5, 2.1, 1.5); st.box(0, 0.5, 0, len, h - 0.45, 0.6, M.plaster).box(0, 0.5, 0, len + 0.04, 0.85, 0.7, tint(M.planksDark, 0x3f3631)).box(0, 1.34, 0, len + 0.06, 0.08, 0.76, M.beamDark);
    const n = Math.max(2, Math.round(len / 3.4)); for (let i = 0; i < n; i++) { const X = -len / 2 + ((i + 0.5) / n) * len, s = i % 2; for (const f of [-1, 1]) st.box(X, 1.72, f * 0.3, s ? 0.22 : 0.34, s ? 0.6 : 0.34, 0.05, tint(M.lacquer, 0x14100e)); post(-len / 2 + (i / n) * len, 0.5, -0.36, h - 0.5, 0.16, M.beamDark); }
    // coping
    const c = tint(M.lacquer, 0x40484d); for (const f of [1, -1]) st.smooth(() => { const m = Math.max(1, Math.round(len / 5)); for (let i = 0; i < m; i++) { const a = f * (-len / 2 - 0.2 + (i / m) * (len + 0.4)), b = f * (-len / 2 - 0.2 + ((i + 1) / m) * (len + 0.4)), q = M.tile.s; st.quad(V(a, h - 0.02, f * 0.88), V(b, h - 0.02, f * 0.88), V(b, h + 0.58, 0), V(a, h + 0.58, 0), M.tile, [[a * q, 0], [b * q, 0], [b * q, 1.06 * q], [a * q, 1.06 * q]]); } });
    for (const f of [1, -1]) st.box(0, h - 0.12, f * 0.82, len + 0.4, 0.1, 0.1, c).box(0, h - 0.1, f * 0.45, len + 0.3, 0.06, 0.8, M.planksDark); st.box(0, h + 0.5, 0, len + 0.45, 0.2, 0.26, c).tube([V(-len / 2 - 0.25, h + 0.74, 0), V(len / 2 + 0.25, h + 0.74, 0)], 0.1, 6, c);
  });
  block(x, z, len, 1.1, y - 7, y + h + 0.5, ry);
}
function torii(x, z, ry, k = 1) {
  const y = height(x, z);
  st.at(x, y, z, ry, () => {
    for (const s of [-1, 1]) st.tube([V(s * 2.05 * k, -0.5, 0), V(s * 1.86 * k, 4.1 * k, 0)], [0.25 * k, 0.2 * k], 12, M.vermilion).cyl(s * 2.04 * k, -0.5, 0, 0.34 * k, 0.31 * k, 0.95 * k, 12, M.lacquer);
    st.box(0, 3.15 * k, 0, 4.9 * k, 0.27 * k, 0.22 * k, M.vermilion).box(0, 3.42 * k, 0, 0.42 * k, 0.6 * k, 0.12 * k, M.vermilion);
    const top = (y0, h, w, dd, m) => { for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 - 1, b = ((i + 1) / 8) * 2 - 1, f = (u) => y0 + 0.28 * k * Math.pow(Math.abs(u), 2.4); const A = [V(a * w, f(a), dd), V(b * w, f(b), dd), V(b * w, f(b) + h, dd), V(a * w, f(a) + h, dd)], B = A.map((v) => V(v.x, v.y, -dd)); st.quad(...A, m).quad(B[1], B[0], B[3], B[2], m).quad(A[3], A[2], B[2], B[3], m).quad(A[1], A[0], B[0], B[1], m); if (!i) st.quad(B[0], A[0], A[3], B[3], m); if (i === 7) st.quad(A[1], B[1], B[2], A[2], m); } };
    top(4.05 * k, 0.28 * k, 2.95 * k, 0.17 * k, M.vermilion); top(4.33 * k, 0.17 * k, 3.15 * k, 0.27 * k, M.lacquer);
    st.tube([V(-1.9 * k, 2.95 * k, 0.06), V(-0.9 * k, 2.6 * k, 0.1), V(0, 2.78 * k, 0.1), V(0.9 * k, 2.6 * k, 0.1), V(1.9 * k, 2.95 * k, 0.06)], [0.05, 0.13, 0.1, 0.13, 0.05], 8, M.rope); for (const q of [-0.9, 0, 0.9]) st.box(q * k, 2.05 * k, 0.12, 0.17, 0.5, 0.02, tint(M.cloth, 0xf4efe2));
  });
  const c = Math.cos(ry), s = Math.sin(ry);
  for (const q of [-1.9 * k, 1.9 * k]) addRound({ x: x + c * q, z: z - s * q, r: 0.35 * k });
}
function toro(x, z) { const y = height(x, z), s = M.stone; st.cyl(x, y - 0.2, z, 0.42, 0.36, 0.4, 6, s).cyl(x, y + 0.2, z, 0.17, 0.15, 0.85, 8, s).cyl(x, y + 1.02, z, 0.2, 0.36, 0.2, 6, s); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28; st.box(x + Math.cos(a) * 0.24, y + 1.22, z + Math.sin(a) * 0.24, 0.08, 0.32, 0.08, s); } gl.box(x, y + 1.24, z, 0.26, 0.28, 0.26, paper); st.cyl(x, y + 1.54, z, 0.56, 0.12, 0.3, 6, s).blob(x, y + 1.93, z, 0.11, s, 1.3, 0.03, 1); lamps.push({ x, y: y + 1.5, z }); addRound({ x, z, r: 0.42 }); }
const stand = (x, z, h = 1.5) => { const y = height(x, z); st.box(x, y - 0.3, z, 0.13, h + 0.34, 0.13, M.beam).box(x, y - 0.1, z, 0.3, 0.18, 0.3, M.stoneDark, 0.8); lamp(x, y + h + 0.06, z); };
const crates = (x, z, n, seed) => { const r = rng(seed); for (let i = 0; i < n; i++) { const a = x + (r() - 0.5) * 2.6, b = z + (r() - 0.5) * 2.6, s = 0.8 + r() * 0.5, y = height(a, b); st.at(a, y - 0.05, b, 0, () => { st.box(0, 0.03, 0, s * 0.96, s * 0.94, s * 0.96, tint(M.planks, 0xa3835f)); for (const p of [-1, 1]) for (const q of [-1, 1]) st.box(p * s * 0.47, 0, q * s * 0.47, 0.09, s, 0.09, M.beam); for (const q of [0.02, 0.9]) for (const p of [-1, 1]) st.box(0, q * s, p * s * 0.48, s * 0.95, 0.08, 0.06, M.beam).box(p * s * 0.48, q * s, 0, 0.06, 0.08, s * 0.95, M.beam); st.tube([V(-s * 0.2, s * 1.0, -s * 0.5), V(-s * 0.2, s * 1.02, s * 0.5)], 0.02, 4, M.rope); }); block(a, b, s, s, y - 0.5, y + s); } };
const bales = (x, z) => { const y = height(x, z); for (let i = 0; i < 5; i++) { const X = x + (i % 3) * 0.95 - 0.9 + (i > 2 ? 0.45 : 0), Y = y + 0.42 + (i > 2 ? 0.72 : 0), Z = z; st.tube([V(X, Y, Z - 0.82), V(X, Y, Z - 0.7), V(X, Y, Z), V(X, Y, Z + 0.7), V(X, Y, Z + 0.82)], [0.3, 0.42, 0.45, 0.42, 0.3], 12, tint(M.straw, 0xc9ae72)); for (const q of [-0.5, 0, 0.5]) st.tube([V(X, Y, Z + q - 0.03), V(X, Y, Z + q + 0.03)], 0.465, 12, M.rope, false); } block(x, z, 3, 1.7, y - 0.5, y + 1.6); };
const campfire = (x, z) => { const y = height(x, z); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; st.blob(x + Math.cos(a) * 0.62, y + 0.05, z + Math.sin(a) * 0.62, 0.15, M.rockDark, 0.8, 0.2, 1); } for (let i = 0; i < 6; i++) { const a = i * 1.05; st.rod(V(x + Math.cos(a) * 0.5, y + 0.05, z + Math.sin(a) * 0.5), V(x - Math.cos(a) * 0.06, y + 0.42, z - Math.sin(a) * 0.06), 0.055, tint(M.bark, 0x4a3b30), 6); } lamps.push({ x, y: y + 0.9, z, fire: true }); flames.push([x, y + 0.08, z, 1]); };
export const fires = [], flames = [];
const pier = (p) => {
  const r = rng(p.x | 0); for (let z = p.z0; z < p.z1; z += 0.55) st.at(p.x + (r() - 0.5) * 0.1, 1.36 + (r() - 0.5) * 0.025, z + 0.27, (r() - 0.5) * 0.03, () => st.box(0, 0, 0, 3.75 + r() * 0.25, 0.12, 0.5, tint(M.beamGrey, r() < 0.3 ? 0x7d6d5d : 0x94826e)));
  for (const s of [-1.4, 1.4]) st.box(p.x + s, 1.1, (p.z0 + p.z1) / 2, 0.24, 0.26, p.z1 - p.z0, M.beam);
  for (let z = p.z0 + 1; z < p.z1; z += 5) { for (const s of [-1.85, 1.85]) { st.tube([V(p.x + s, -7, z), V(p.x + s * 0.99, 2.15, z)], [0.2, 0.16], 9, tint(M.bark, 0x74604f)); st.tube([V(p.x + s, 1.55, z), V(p.x + s, 1.8, z)], 0.2, 8, M.rope, false); } st.box(p.x, 0.86, z, 4.1, 0.24, 0.24, M.beam); }
  for (const z of [p.z0 + 6, p.z1 - 2]) { st.box(p.x + 1.8, 1.5, z, 0.12, 1.55, 0.12, M.beam); lamp(p.x + 1.8, 3.08, z); }
};
const banner = (x, z, col, h = 5) => { const y = height(x, z), c = tint(M.cloth, col); st.tube([V(x, y - 0.3, z), V(x, y + h, z)], 0.045, 6, M.bamboo).rod(V(x, y + h - 0.12, z), V(x + 0.92, y + h - 0.12, z), 0.022, M.bamboo); st.smooth(() => { for (let i = 0; i < 6; i++) { const f = (t) => Math.sin(t * 5 + x) * 0.09 * t, a = i / 6, b = (i + 1) / 6, p = (q, t) => V(x + 0.05 + q * 0.82, y + h - 0.16 - t * 2.75, z + f(t) + q * f(t) * 0.8); for (const s of [0, 1]) { const A = [p(0, b), p(1, b), p(1, a), p(0, a)]; if (s) A.reverse(); st.quad(...A, c); } } }); for (const s of [0.05, -0.05]) st.cyl(x + 0.46, y + h - 1.35, z + s, 0.001, 0.001, 0.01, 3, c); st.tube([V(x + 0.46, y + h - 1.15, z - 0.07), V(x + 0.46, y + h - 1.15, z + 0.07)], 0.24, 14, tint(M.cloth, 0xf0e8d2)); };
export const BOATS = [[-12, 30], [-18, 28], [14, 31]].map(([x, z]) => [P.village.x + x, P.village.z + z, 0.6 + x]); // drawn up on the beach
function boat(x, z, ry, l = 5) { // an upturned bow, flat bottom, one oar; it lies as the beach slopes
  const s = Math.sin(ry), c = Math.cos(ry), y = height(x, z), pitch = -Math.atan2(height(x + s * 1.7, z + c * 1.7) - height(x - s * 1.7, z - c * 1.7), 3.4), roll = Math.atan2(height(x + c * 0.6, z - s * 0.6) - height(x - c * 0.6, z + s * 0.6), 1.2);
  st.at(x, y + 0.1, z, ry, () => { const S = []; for (let i = 0; i <= 8; i++) { const t = i / 8, w = 0.72 * Math.sin(Math.min(1, (1 - t) * 1.6 + 0.12) * 1.57) * (t < 0.12 ? 0.86 : 1), rise = 0.75 * Math.pow(t, 3.2); S.push([(t - 0.45) * l, w, rise]); } for (const f of [1, -1]) st.smooth(() => { for (let i = 0; i < 8; i++) { const [a, w, u] = S[i], [b, v, k] = S[i + 1], A = [V(f * w * 0.62, u - 0.12, a), V(f * v * 0.62, k - 0.12, b), V(f * v, k + 0.42, b), V(f * w, u + 0.42, a)], B = A.map((q) => V(q.x * 0.9, q.y + 0.02, q.z)); if (f > 0) A.reverse(); else B.reverse(); st.quad(...A, tint(M.hull, 0x8a6e52)).quad(...B, tint(M.hull, 0x9a8164)); } }); for (const i of [0, 8]) { const [a, w, u] = S[i], Q = [V(w * 0.62, u - 0.12, a), V(-w * 0.62, u - 0.12, a), V(-w, u + 0.42, a), V(w, u + 0.42, a)], q = Q.map((p) => V(p.x, p.y, p.z + (i ? -0.04 : 0.04))); (i ? Q : q).reverse(); st.quad(...Q, tint(M.hull, 0x8a6e52)).quad(...q, tint(M.hull, 0x9a8164)); } for (let i = 0; i < 8; i++) { const [a, w, u] = S[i], [b, v, k] = S[i + 1]; st.quad(V(-w * 0.6, u - 0.1, a), V(-v * 0.6, k - 0.1, b), V(v * 0.6, k - 0.1, b), V(w * 0.6, u - 0.1, a), M.deck); for (const f of [1, -1]) st.rod(V(f * w, u + 0.43, a), V(f * v, k + 0.43, b), 0.045, M.beam, 5); } for (const q of [-0.3, 0, 0.26]) st.box(0, 0.22, q * l, 1.25, 0.07, 0.3, M.planks); st.rod(V(0.35, 0.3, -l * 0.5), V(-0.1, 0.55, l * 0.35), 0.035, M.beamGrey, 5).box(0.33, 0.2, -l * 0.52, 0.16, 0.03, 0.8, M.planks); }, pitch, roll);
  block(x, z, 1.5, l, y - 1, y + 1, ry);
}

function build() {
  Object.values(PIERS).forEach(pier);
  // Isohama
  const v = P.village;
  farmhouse(v.x - 24, v.z - 8, 0.5); farmhouse(v.x - 14, v.z - 28, 0.2); farmhouse(v.x + 16, v.z - 26, -0.3, 9, 6.5);
  farmhouse(v.x + 26, v.z - 4, -0.7); farmhouse(v.x - 30, v.z + 14, 0.9, 7, 5); farmhouse(v.x + 24, v.z + 18, -1.1, 7, 5);
  storehouse(v.x + 34, v.z - 22, -0.5); bales(v.x + 29, v.z - 15);
  pavilion(v.x, v.z - 15, 0, 9, 6, 'thatch');
  stand(v.x - 6, v.z - 7); stand(v.x + 6, v.z - 7); stand(v.x - 4, v.z + 24); stand(v.x + 15, v.z + 6);
  crates(v.x + 8, v.z + 27, 4, 3); crates(v.x - 13, v.z + 22, 3, 4);
  for (const b of BOATS) boat(...b);
  campfire(v.x + 5, v.z + 9); fires.push({ x: v.x + 5, z: v.z + 9 });
  // Net racks and drying fish
  const net = tint(M.cloth, 0x7c8a80);
  for (const dx of [-22, -17]) { const y = height(v.x + dx, v.z + 21), X = v.x + dx, Z = v.z + 21; for (const q of [0, 4]) st.tube([V(X + q, y - 0.3, Z), V(X + q, y + 2.05, Z)], 0.06, 6, M.bamboo); st.rod(V(X - 0.3, y + 1.95, Z), V(X + 4.3, y + 1.95, Z), 0.045, M.bamboo); for (let i = 0; i < 11; i++) { const t = X + 0.15 + i * 0.37, s = Math.sin(i * 1.7) * 0.12; st.rod(V(t, y + 1.95, Z), V(t + s, y + 0.55 + Math.abs(s), Z + 0.05), 0.012, net, 3); if (i < 10) for (let k = 0; k < 6; k++) st.rod(V(t, y + 0.65 + k * 0.22, Z), V(t + 0.37, y + 0.62 + ((k + i) % 2) * 0.09 + k * 0.22, Z + 0.02), 0.008, net, 3); } for (let i = 0; i < 7; i++) st.blob(X + 0.4 + i * 0.5, y + 1.72, Z - 0.05, 0.13, tint(M.lacquer, 0x9aa3a5), 1.7, 0.05, 1, 0.35, 0.5); }
  // Shrine
  torii(-219, -91, 0.75); torii(-212, -85, 0.75, 0.85);
  pavilion(P.shrine.x - 2, P.shrine.z - 4, 0.6, 7, 5, 'red'); toro(P.shrine.x - 6, P.shrine.z + 5); toro(P.shrine.x + 5, P.shrine.z - 2);
  // Teahouse and the oil merchant's camp
  pavilion(P.tea.x - 1, P.tea.z - 5, 0.15, 7, 5, 'thatch'); stand(P.tea.x + 5, P.tea.z - 1); crates(P.tea.x - 6, P.tea.z + 1, 2, 9);
  const s = P.sakuma; campfire(s.x, s.z); fires.push({ x: s.x, z: s.z });
  st.at(s.x - 4, height(s.x - 4, s.z - 5), s.z - 5, 0.5, () => { // handcart with oil casks
    st.box(0, 0.72, 0, 1.7, 0.1, 3.1, M.deck); for (const q of [-1, 1]) { st.box(q * 0.86, 0.72, 0, 0.09, 0.42, 3.1, M.beam).rod(V(q * 0.6, 0.75, 1.5), V(q * 0.5, 0.95, 3.1), 0.05, M.beam, 6); st.tube([V(q * 1.0, 0.68, 0), V(q * 1.12, 0.68, 0)], 0.68, 18, M.beam); st.tube([V(q * 0.92, 0.68, 0), V(q * 1.2, 0.68, 0)], 0.13, 8, M.beamDark); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28; st.rod(V(q * 1.13, 0.68, 0), V(q * 1.13, 0.68 + Math.sin(a) * 0.62, Math.cos(a) * 0.62), 0.035, M.beamDark, 4); } }
    for (const [a, b] of [[-0.4, -0.8], [0.4, -0.8], [-0.4, 0.05], [0.4, 0.05], [0, 0.95]]) barrel(a, 0.82, b, 0.36, 0.85);
  });
  block(s.x - 4, s.z - 5, 2.4, 3.4, 5, 12, 0.5);
  // Kurosaki castle
  const c = P.castle, y = c.h, L = c.x - 40, R = c.x + 40, T = c.z - 36, B = c.z + 36;
  wall(L, B, c.x - 5, B, y); wall(c.x + 5, B, R, B, y); wall(R, B, R, T, y); wall(R, T, L, T, y);
  wall(L, T, L, c.z - 12, y); wall(L, c.z - 6.5, L, B, y); // the fallen stretch: a quiet way in on the west side
  { const r = rng(91); for (let i = 0; i < 22; i++) st.blob(L + (r() - 0.45) * 4.2, y - 0.35 + r() * 0.3, c.z - 11.6 + (i / 22) * 5.2, 0.35 + r() * 0.5, tint(M.rock, [0x9a968a, 0x85827a, 0xa39c8c][i % 3]), 0.7, 0.22, 1); }
  for (const q of [-5.8, 5.8]) { rampart(c.x + q, y - 4, B, 2.2, 2.8, 4.6, 0.9); st.box(c.x + q, y + 0.6, B, 0.9, 4.8, 0.9, M.beamDark); for (const h of [1.2, 2.6, 4]) st.box(c.x + q, y + h, B, 0.96, 0.16, 0.96, iron); block(c.x + q, B, 2.6, 3.2, y - 4, y + 6); }
  st.box(c.x, y + 4.0, B, 13.2, 0.75, 1, M.beamDark).box(c.x, y + 4.7, B, 12.6, 2.6, 4, M.plaster).box(c.x, y + 4.7, B, 12.7, 1.1, 4.1, tint(M.planksDark, 0x3f3631)).box(c.x, y + 5.78, B, 12.8, 0.1, 4.2, M.beamDark).tiled(c.x, y + 7.35, B, 12.6, 4, 2.7, { over: 1.25, lift: 0.4 });
  for (const f of [-1, 1]) st.box(c.x + f * 4.45, y - 0.1, B - 1.7, 0.16, 4.1, 3.4, M.planksDark); for (const q of [-3.6, -1.2, 1.2, 3.6]) st.box(c.x + q, y + 5.95, B + 2.0, 1.5, 0.95, 0.08, tint(M.beamDark, 0x2b211b)).pane(c.x + q, y + 5.98, B + 2.05, 1.36, 0.88, 0, 1);
  stand(c.x - 8.5, B + 4); stand(c.x + 8.5, B + 4);
  // Keep
  const K = { x: c.x + 10, z: c.z - 20 }, black = tint(M.planksDark, 0x37302c);
  rampart(K.x, y - 2, K.z, 21.4, 17.8, 8, 2.8, 1.8); block(K.x, K.z, 25, 21, y - 2, y + 30);
  let ky = y + 6;
  [[20, 16.5, 4], [15.5, 12.5, 3.5], [11.5, 9, 3.2], [8, 6.5, 3]].forEach(([w, d, h], i) => {
    st.box(K.x, ky, K.z, w, h + 0.4, d, M.plaster).box(K.x, ky, K.z, w + 0.14, h * 0.5, d + 0.14, black).box(K.x, ky + h * 0.5, K.z, w + 0.24, 0.12, d + 0.24, M.beamDark).box(K.x, ky + h - 0.05, K.z, w + 0.5, 0.3, d + 0.5, M.plaster);
    for (const f of [0, 1, 2, 3]) { const S = f % 2 ? d : w, off = (f % 2 ? w : d) / 2, n = Math.max(2, Math.round(S / 3)); st.at(K.x, ky, K.z, f * Math.PI / 2, () => { for (let q = 0; q < n; q++) { const X = -S / 2 + ((q + 0.5) / n) * S; st.box(X, h * 0.56, off + 0.03, 1.15, h * 0.31, 0.1, tint(M.beamDark, 0x241b16)).pane(X, h * 0.57, off + 0.085, 1.02, h * 0.28, 0, 1); for (const e of [-0.34, -0.12, 0.12, 0.34]) st.box(X + e, h * 0.56, off + 0.11, 0.07, h * 0.31, 0.05, M.beamDark); st.box(X, h * 0.22, off + 0.1, 0.2, 0.34, 0.04, tint(M.lacquer, 0x0f0c0b)); }
      if (i < 3 && (f % 2 === 0 ? i !== 1 : i === 1)) { const G = S * 0.34, zz = off + 0.55; st.at(0, h + 0.55, zz, 0, () => { const H = G * 0.72; for (const e of [1, -1]) st.smooth(() => { for (let j = 0; j < 4; j++) { const p = (t, z0) => V(e * G * (1 - t), H * Math.pow(t, 1.35), z0), a = j / 4, b = (j + 1) / 4, A = [p(a, 1), p(a, -1.9), p(b, -1.9), p(b, 1)], q = M.tile.s, uv = [[0, a * G * q], [2.9 * q, a * G * q], [2.9 * q, b * G * q], [0, b * G * q]]; if (e < 0) { A.reverse(); uv.reverse(); } st.quad(...A, M.tile, uv); } }); st.tri(V(-G * 0.86, 0, 0.72), V(G * 0.86, 0, 0.72), V(0, H * 0.88, 0.72), M.plaster); for (const e of [1, -1]) st.rod(V(e * G, 0.02, 1), V(0, H, 1), 0.12, M.plaster, 5); st.tube([V(0, H + 0.08, 1.15), V(0, H + 0.08, -1.7)], 0.17, 7, tint(M.lacquer, 0x40484d)); st.box(0, H * 0.22, 0.76, 0.5, 0.4, 0.05, black); }); } }); }
    if (i < 3) st.slopes(K.x, ky + h + 0.12, K.z, w / 2 + 1.7, d / 2 + 1.7, [15.5, 11.5, 8][i] / 2 - 0.1, [12.5, 9, 6.5][i] / 2 - 0.1, 1.55, M.tile, { lift: 0.7, thick: 0.18, edge: tint(M.beamDark, 0x33383b), under: M.plaster, nx: 14, nt: 4 }); else st.tiled(K.x, ky + h + 0.1, K.z, w, d, 3, { over: 1.6, lift: 0.7 });
    if (i < 3) for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const a = [w / 2 + 1.7, d / 2 + 1.7], b = [[15.5, 11.5, 8][i] / 2, [12.5, 9, 6.5][i] / 2], pts = []; for (let k = 0; k <= 5; k++) { const t = k / 5; pts.push(V(K.x + sx * lerp(a[0], b[0], t), ky + h + 0.22 + 1.55 * Math.pow(t, 1.35) + 0.7 * (1 - t) * (1 - t), K.z + sz * lerp(a[1], b[1], t))); } st.tube(pts, 0.16, 6, tint(M.lacquer, 0x40484d)); }
    ky += h + 1.25;
  });
  for (const f of [1, -1]) { const X = K.x + f * 3.55, Y = ky + 1.95; st.tube([V(X, Y, K.z), V(X - f * 0.25, Y + 0.45, K.z), V(X - f * 0.1, Y + 0.95, K.z), V(X + f * 0.3, Y + 1.3, K.z)], [0.3, 0.27, 0.16, 0.03], 8, tint(M.brass, 0xe0b04a)); st.box(X + f * 0.25, Y + 1.05, K.z, 0.5, 0.45, 0.06, tint(M.brass, 0xe0b04a), 0.4); } // roof fish
  pavilion(c.x - 22, c.z - 22, 0.0, 12, 8); // records hall, where the letter is
  st.box(c.x - 24, y + 0.18, c.z - 24.4, 1.8, 0.6, 0.9, tint(M.lacquer, 0x2a1512)).box(c.x - 24, y + 0.78, c.z - 24.4, 1.9, 0.06, 1, M.lacquer).box(c.x - 24, y + 0.84, c.z - 24.4, 0.9, 0.24, 0.5, tint(M.lacquer, 0x7a1e16)).box(c.x - 24, y + 1.0, c.z - 24.13, 0.18, 0.12, 0.04, M.brass); block(c.x - 24, c.z - 24.4, 1.9, 1, y - 1, y + 1.1);
  for (let q = 0; q < 5; q++) { const X = c.x - 27 + q * 2.4; if (q === 1) continue; st.box(X, y + 0.18, c.z - 25.6, 1.9, 2.2, 0.5, M.planks); for (let k = 0; k < 3; k++) for (let j = 0; j < 7; j++) st.tube([V(X - 0.75 + j * 0.25, y + 0.55 + k * 0.62, c.z - 25.3), V(X - 0.75 + j * 0.25, y + 0.55 + k * 0.62, c.z - 25.1)], 0.075, 7, tint(M.cloth, [0xe6dcc0, 0xcdbb94, 0x8f3a2a][(j + k + q) % 3])); }
  lamp(c.x - 19, y + 0.5, c.z - 24); st.box(c.x - 19, y + 0.15, c.z - 24, 0.4, 0.32, 0.4, M.beam);
  storehouse(c.x + 27, c.z + 16, -Math.PI / 2, 9, 6); storehouse(c.x + 27, c.z + 3, -Math.PI / 2, 9, 6); storehouse(c.x - 28, c.z + 20, Math.PI / 2, 10, 6);
  crates(c.x + 12, c.z + 24, 5, 11); crates(c.x - 14, c.z + 8, 4, 12); crates(c.x + 5, c.z - 2, 4, 13); bales(c.x + 18, c.z + 10); bales(c.x - 20, c.z + 27);
  for (const [dx, dz] of [[-6, 20], [6, 20], [-12, -10], [-30, -8], [20, -4]]) stand(c.x + dx, c.z + dz);
  for (const dx of [-14, -11, 11, 14]) banner(c.x + dx, B + 5, INK.azurite);
  // Watch camp: curtains, tents, a fire to talk around
  const w = P.camp; campfire(w.x, w.z - 2);
  for (const [dx, dz, ry, len] of [[0, -14, 0, 24], [-15, -3, Math.PI / 2, 20], [15, -3, Math.PI / 2, 20]]) {
    st.at(w.x + dx, w.h, w.z + dz, ry, () => { const cl = tint(M.cloth, 0xe9e1cc), bl = tint(M.cloth, INK.azurite), n = Math.round(len * 1.5), f = (x2, t) => Math.sin(x2 * 2.1) * 0.07 * (1 - t * 0.6) + Math.sin(x2 * 0.7) * 0.06; st.smooth(() => { for (let i = 0; i < n; i++) for (const [t0, t1, m] of [[0, 0.55, cl], [0.55, 0.72, bl], [0.72, 1, cl]]) { const a = -len / 2 + (i / n) * len, b = -len / 2 + ((i + 1) / n) * len, A = [V(a, 0.05 + t0 * 2.15, f(a, t0)), V(b, 0.05 + t0 * 2.15, f(b, t0)), V(b, 0.05 + t1 * 2.15, f(b, t1)), V(a, 0.05 + t1 * 2.15, f(a, t1))]; st.quad(...A, m); } }); st.smooth(() => { for (let i = 0; i < n; i++) for (const [t0, t1, m] of [[0, 0.55, cl], [0.55, 0.72, bl], [0.72, 1, cl]]) { const a = -len / 2 + (i / n) * len, b = -len / 2 + ((i + 1) / n) * len; st.quad(V(b, 0.05 + t0 * 2.15, f(b, t0) - 0.02), V(a, 0.05 + t0 * 2.15, f(a, t0) - 0.02), V(a, 0.05 + t1 * 2.15, f(a, t1) - 0.02), V(b, 0.05 + t1 * 2.15, f(b, t1) - 0.02), m); } }); st.rod(V(-len / 2, 2.2, 0), V(len / 2, 2.2, 0), 0.03, M.rope); for (let q = -len / 2; q <= len / 2; q += 4) st.tube([V(q, -0.2, 0.1), V(q, 2.6, 0.1)], 0.055, 6, M.bamboo); });
    block(w.x + dx, w.z + dz, len, 0.4, w.h - 1, w.h + 2.1, ry);
  }
  for (const [dx, dz] of [[-9, -9], [9, -9]]) { st.at(w.x + dx, w.h, w.z + dz, 0, () => { st.slopes(0, 0, 0, 2.15, 2.1, 1.7, 0.03, 2.7, M.canvas, { curve: 1.12, lift: 0, thick: 0.02, under: tint(M.canvas, 0x8f8468), nx: 6, nt: 4 }); st.rod(V(-1.95, 2.72, 0), V(1.95, 2.72, 0), 0.05, M.bamboo); for (const f of [-1, 1]) for (const e of [-1, 1]) st.rod(V(f * 1.8, 2.7, 0), V(f * 3, 0, e * 2.5), 0.014, M.rope, 3); }); block(w.x + dx, w.z + dz, 3.6, 3.6, w.h - 1, w.h + 2.4); }
  stand(w.x - 8, w.z + 9); stand(w.x + 8, w.z + 9); crates(w.x + 6, w.z + 4, 3, 21); crates(w.x - 7, w.z + 3, 4, 22); banner(w.x - 5, w.z + 13, INK.vermilion); banner(w.x + 5, w.z + 13, INK.vermilion);
  // Mission island: a church in Japanese timber with a cross, a press-house, a storehouse
  const m = P.mission, my = m.h;
  st.box(172, my - 0.9, 318, 12.6, 1.25, 20.6, M.stone, 0.98).box(172, my + 0.35, 318, 10.4, 5.1, 18.4, M.plaster).box(172, my + 0.35, 318, 10.5, 1.3, 18.5, M.planks); block(172, 318, 11, 19, my - 1, my + 9);
  for (let q = -3; q <= 3; q++) for (const sx of [-1, 1]) { post(172 + sx * 5.25, my + 0.35, 318 + q * 3, 5.1, 0.26); if (q < 3) st.box(172 + sx * 5.24, my + 2.2, 319.5 + q * 3, 0.1, 1.9, 1.1, tint(M.beamDark, 0x2b211b)).pane(172 + sx * 5.31, my + 2.24, 319.5 + q * 3, 1, 1.8, sx * Math.PI / 2, 1); }
  for (const sx of [-1, 1]) for (const h of [1.65, 4.2, 5.2]) st.box(172 + sx * 5.25, my + h, 318, 0.2, 0.18, 18.6, M.beam); for (const f of [-1, 1]) { for (const h of [1.65, 4.2, 5.2]) st.box(172, my + h, 318 + f * 9.25, 10.6, 0.18, 0.2, M.beam); for (const q of [-5.2, -2.2, 2.2, 5.2]) post(172 + q, my + 0.35, 318 + f * 9.25, 5.1, 0.24); }
  st.at(172, my + 5.45, 318, Math.PI / 2, () => st.tiled(0, 0, 0, 18.5, 10.5, 5, { over: 1.4, lift: 0.5 }));
  st.box(172, my + 8.6, 311, 2.8, 4.2, 2.8, M.plaster).box(172, my + 8.6, 311, 2.9, 1.5, 2.9, M.planksDark); for (const f of [0, 1, 2, 3]) st.at(172, my + 10.5, 311, f * Math.PI / 2, () => st.box(0, 0, 1.4, 1.3, 1.5, 0.06, tint(M.lacquer, 0x1a1411)).box(0, 1.5, 1.42, 1.6, 0.12, 0.1, M.beam)); st.tube([V(172, my + 10.7, 311), V(172, my + 11.1, 311), V(172, my + 11.5, 311)], [0.42, 0.36, 0.12], 10, M.brass); st.slopes(172, my + 12.75, 311, 2.3, 2.3, 0.1, 0.1, 2, M.tile, { lift: 0.4, nx: 6, nt: 4 });
  st.box(172, my + 14.6, 311, 0.16, 2.3, 0.16, M.brass).box(172, my + 15.9, 311, 1.25, 0.16, 0.16, M.brass);
  st.box(172, my + 0.35, 308.68, 2.9, 3.6, 0.16, M.beamDark); for (const f of [-1, 1]) { st.box(172 + f * 0.66, my + 0.4, 308.58, 1.26, 3.3, 0.1, M.planksDark); for (const h of [0.9, 2.8]) st.box(172 + f * 0.66, my + h, 308.51, 1.2, 0.09, 0.04, iron); } st.pane(172, my + 4.35, 308.62, 1.5, 0.75, Math.PI, 1); for (const [a, b] of [[0, 0.24], [0.9, 0.1]]) st.box(172, my - 0.15 - a * 0.2, 307.6 - a, 3.6 + b, 0.4, 1.1, M.stone);
  pavilion(228, 322, 0, 12, 8); // the press
  st.box(230, my + 0.18, 319.6, 1.7, 0.72, 0.9, M.beam).box(230, my + 0.9, 319.6, 1.3, 0.1, 0.8, tint(M.beam, 0x8d6c4c)); for (const f of [-1, 1]) st.box(230 + f * 0.62, my + 0.9, 319.6, 0.18, 1.6, 0.22, M.beamDark); st.box(230, my + 2.4, 319.6, 1.6, 0.22, 0.3, M.beamDark).cyl(230, my + 1.3, 319.6, 0.09, 0.09, 1.1, 8, M.brass).box(230, my + 1.18, 319.6, 0.8, 0.14, 0.6, M.beamDark).box(230.1, my + 1.0, 319.55, 0.5, 0.02, 0.36, tint(M.cloth, 0xf3ecd8)); block(230, 319.6, 1.9, 1, my - 1, my + 1.1); lamp(226, my + 0.62, 319.8); st.box(226, my + 0.18, 319.8, 0.7, 0.4, 0.7, M.planks);
  for (let i = 0; i < 9; i++) { st.quad(V(223.2 + i * 0.75, my + 2.1, 318.4), V(223.7 + i * 0.75, my + 2.1, 318.42), V(223.7 + i * 0.75, my + 2.75, 318.4), V(223.2 + i * 0.75, my + 2.75, 318.4), tint(M.cloth, 0xf0e8d4)); } st.rod(V(222.6, my + 2.78, 318.4), V(230.4, my + 2.74, 318.4), 0.012, M.rope, 3);
  storehouse(214, 326, 0, 8, 6); storehouse(234, 304, -1.57, 8, 6);
  for (const [x, z, n, k] of [[212, 306, 4, 31], [222, 300, 3, 32], [218, 316, 3, 33], [184, 262, 4, 34], [197, 258, 3, 35]]) crates(x, z, n, k);
  stand(184, 296); stand(196, 280); stand(214, 300); stand(222, 310); stand(206, 318);
}
build();

// Tall pampas grass: where to disappear.
[[-206, -6, 6], [-182, -22, 6], [-162, -60, 6], [-104, -80, 5], [-60, -54, 6], [-20, -70, 6], [14, -104, 6], [40, -112, 6], [96, -110, 6], [22, -140, 5], [21, -166, 5], [20, -180, 5.5], [38, -186, 4.5],
  [46, -158, 5], [36, -166, 4], [64, -150, 4.5], [52, -178, 4], [92, -146, 4.5], [84, -160, 3.5], [70, -174, 3.2], [140, -74, 6], [186, -46, 6], [206, -48, 6], [218, -24, 5], [228, -20, 4.6], [252, -18, 5], [262, -36, 5], [236, -45, 2.6],
  [206, 292, 5], [204, 308, 4.5], [216, 296, 4], [226, 312, 3.6], [238, 314, 4.5], [208, 334, 5], [222, 334, 5], [180, 282, 5], [158, 300, 6]].forEach(([x, z, r]) => cover.push({ x, z, r }));

export function addBuildings(scene) {
  scene.add(st.mesh()); scene.add(new THREE.Mesh(gl.geometry(), glow));
}
export function lampHour(night, storm) { const k = Math.max(night, storm * 0.8); glow.color.setScalar(lerp(0.9, 3.4, k)); lampGlow.value = lerp(0, 1.5, k); }
// Is this point inside a roof? Only the camera asks, so it never ends up in the thatch.
export function inRoof(x, y, z) {
  for (const k of st.lids) { const e = k.inv.elements, a = Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12] - k.x), c = Math.abs(e[2] * x + e[6] * y + e[10] * z + e[14] - k.z); if (a > k.W0 + 0.2 || c > k.D0 + 0.2) continue;
    const t = Math.min(1, Math.max(0, Math.min((k.W0 - a) / (k.W0 - k.W1), (k.D0 - c) / (k.D0 - k.D1)))), top = k.y + k.h * Math.pow(t, k.curve), q = e[1] * x + e[5] * y + e[9] * z + e[13]; if (q > top - k.thick - 0.24 && q < top + 0.3) return true; }
  return false;
}
export const builtSize = () => st.p.length / 9;
