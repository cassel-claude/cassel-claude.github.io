// Builds models from code. Each face carries a colour, a texture layer and texture coordinates in metres.
import * as THREE from '../vendor/three.module.min.js';
import { rng } from './util.js';
import { SURF, surface } from './gfx.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const INK = {
  gold: 0xd9b45a, goldPale: 0xecd9a0, azurite: 0x27507c, malachite: 0x4f7f57, vermilion: 0xb8402a, lacquer: 0x241d1b,
  plaster: 0xeae3d2, timber: 0x7a5c45, timberDark: 0x4a372b, thatch: 0xa8905f, tile: 0x5d666c, stone: 0x9a968a, stoneDark: 0x77756d,
  straw: 0xc9a860, skin: 0xd9a57e, skinPale: 0xe6bd9c, hair: 0x1f1a1a, canvas: 0xd8c9a6, earth: 0x9a7b55,
};
// A material is a tint, a texture layer, tiles per metre, and whether the grain follows the long edge.
const S = (c, name, s = 0.5, g = 0) => ({ c, l: SURF.indexOf(name), s, g });
export const MAT = {
  planks: S(0x8b6d53, 'planks', 0.5), planksDark: S(0x5a4536, 'planks', 0.5), deck: S(0xa58a68, 'planks', 0.55), beam: S(0x6f523c, 'beam', 0.7, 1), beamDark: S(0x453429, 'beam', 0.7, 1), beamGrey: S(0x857564, 'beam', 0.7, 1),
  thatch: S(0xa28a5e, 'thatch', 0.45), thatchOld: S(0x7f7052, 'thatch', 0.45), tile: S(0x5b656c, 'tile', 0.42), tileWarm: S(0x6d625a, 'tile', 0.42), plaster: S(0xe6dfcd, 'plaster', 0.3), daub: S(0xb3946a, 'daub', 0.4), stone: S(0xa09b8d, 'stone', 0.24), stoneDark: S(0x7d7a70, 'stone', 0.3),
  shoji: S(0xffffff, 'shoji', 1), vermilion: S(0xb5402a, 'beam', 0.6, 1), lacquer: S(0x2a2221, 'plain', 0.5), iron: S(0x3a3e42, 'plain', 1), brass: S(0xc79a4a, 'plain', 1), rope: S(0xa98e62, 'straw', 2, 1), straw: S(0xc2a263, 'straw', 0.7, 1), mat: S(0xb7a673, 'straw', 0.5), canvas: S(0xcdbf9e, 'canvas', 0.32), cloth: S(0xffffff, 'cloth', 1),
  bark: S(0x7a6656, 'bark', 0.5), rock: S(0x8d8a80, 'rock', 0.28), rockDark: S(0x6b6a64, 'rock', 0.35), hull: S(0x7b5a3e, 'planks', 0.42), hullDark: S(0x3a2c25, 'planks', 0.42), bamboo: S(0x9a9a55, 'beam', 0.8, 1),
};
export const tint = (m, c) => ({ ...m, c });

const _v = V(0, 0, 0), _c = new THREE.Color(), _a = V(0, 0, 0), _b = V(0, 0, 0), _n = V(0, 0, 0);
export class Mesher {
  constructor(seed = 1) { this.p = []; this.c = []; this.t = []; this.l = []; this.g = []; this.m = new THREE.Matrix4(); this.r = rng(seed); this.vary = 0.05; this.sm = 0; this.nsm = 0; this.lids = []; }
  at(x, y, z, ry, fn, rx = 0, rz = 0) {
    const old = this.m.clone();
    this.m.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z));
    fn(this); this.m.copy(old); return this;
  }
  smooth(fn) { const o = this.sm; this.sm = ++this.nsm; fn(this); this.sm = o; return this; } // faces made inside share normals
  tri(a, b, c, col, k, uv) {
    const o = typeof col === 'object' ? col : null, q = _c.set(o ? o.c : col), L = o ? o.l : 0; if (k === undefined) k = 1 + (this.r() - 0.5) * this.vary * 2;
    if (!uv) { _n.crossVectors(_a.subVectors(b, a), _b.subVectors(c, a)); const x = Math.abs(_n.x), y = Math.abs(_n.y), z = Math.abs(_n.z), s = o ? o.s : 0.5; uv = [a, b, c].map((v) => (y > x && y > z ? [v.x * s, v.z * s] : x > z ? [v.z * s, v.y * s] : [v.x * s, v.y * s])); }
    [a, b, c].forEach((v, i) => { _v.copy(v).applyMatrix4(this.m); this.p.push(_v.x, _v.y, _v.z); this.c.push(q.r * k, q.g * k, q.b * k); this.t.push(uv[i][0], uv[i][1]); this.l.push(L); this.g.push(this.sm); });
    return this;
  }
  quad(a, b, c, d, col, uv) {
    const k = 1 + (this.r() - 0.5) * this.vary * 2;
    if (!uv && typeof col === 'object' && col.g) { const u = a.distanceTo(b) * col.s, v = a.distanceTo(d) * col.s, ox = this.r() * 7, oy = this.r() * 7; uv = u > v ? [[ox, oy], [ox + u, oy], [ox + u, oy + v], [ox, oy + v]] : [[ox, oy], [ox, oy + u], [ox + v, oy + u], [ox + v, oy]]; }
    return this.tri(a, b, c, col, k, uv && [uv[0], uv[1], uv[2]]).tri(a, c, d, col, k, uv && [uv[0], uv[2], uv[3]]);
  }
  // y is the underside; the top can be scaled for battered stone walls and tapered posts.
  box(x, y, z, w, h, d, col, tw = 1, td = tw) {
    const a = w / 2, b = d / 2, A = a * tw, B = b * td, t = y + h;
    const p = [V(x - a, y, z - b), V(x + a, y, z - b), V(x + a, y, z + b), V(x - a, y, z + b), V(x - A, t, z - B), V(x + A, t, z - B), V(x + A, t, z + B), V(x - A, t, z + B)];
    return this.quad(p[7], p[6], p[5], p[4], col).quad(p[0], p[1], p[2], p[3], col).quad(p[3], p[2], p[6], p[7], col).quad(p[1], p[0], p[4], p[5], col).quad(p[2], p[1], p[5], p[6], col).quad(p[0], p[3], p[7], p[4], col);
  }
  // One pane of paper screen, drawn as a whole number of lattice tiles.
  pane(x, y, z, w, h, ry, nx = Math.max(1, Math.round(w / 0.9)), col = MAT.shoji) {
    return this.at(x, y, z, ry, () => this.quad(V(-w / 2, 0, 0), V(w / 2, 0, 0), V(w / 2, h, 0), V(-w / 2, h, 0), col, [[0, 0], [nx, 0], [nx, 1], [0, 1]]));
  }
  tube(pts, rad, seg, col, cap = true) { // swept round section
    const s = typeof col === 'object' ? col.s : 0.5, R = pts.map((p, i) => { const f = V(0, 0, 0).subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize(), u = Math.abs(f.y) > 0.95 ? V(1, 0, 0) : V(0, 1, 0), a = V(0, 0, 0).crossVectors(u, f).normalize(), b = V(0, 0, 0).crossVectors(f, a), r = Array.isArray(rad) ? rad[i] : rad; return Array.from({ length: seg + 1 }, (_, k) => { const t = (k / seg) * Math.PI * 2; return V(p.x, p.y, p.z).addScaledVector(a, Math.cos(t) * r).addScaledVector(b, Math.sin(t) * r); }); });
    let v = this.r() * 3; const g = typeof col === 'object' && col.g;
    this.smooth(() => { for (let i = 0; i < pts.length - 1; i++) { const L = pts[i].distanceTo(pts[i + 1]) * s, w = Math.max(1, Math.round((Array.isArray(rad) ? rad[0] : rad) * 6.28 * s * 2)) / 2; for (let k = 0; k < seg; k++) { const a = (k / seg) * w, b = ((k + 1) / seg) * w; this.quad(R[i][k], R[i][k + 1], R[i + 1][k + 1], R[i + 1][k], col, g ? [[v, a], [v, b], [v + L, b], [v + L, a]] : [[a, v], [b, v], [b, v + L], [a, v + L]]); } v += L; } });
    if (cap) for (const [i, f] of [[0, 1], [pts.length - 1, 0]]) for (let k = 0; k < seg; k++) this.tri(pts[i], R[i][f ? k + 1 : k], R[i][f ? k : k + 1], col);
    return this;
  }
  cyl(x, y, z, r0, r1, h, seg, col) { return this.tube([V(x, y, z), V(x, y + h, z)], [Math.max(r0, 0.001), Math.max(r1, 0.001)], seg, col); }
  rod(a, b, r, col = MAT.rope, seg = 5) { return this.tube([a, b], r, seg, col, false); }
  blob(x, y, z, r, col, sy = 1, rough = 0.18, detail = 1, sx = 1, sz = 1) {
    const g = new THREE.IcosahedronGeometry(r, detail), q = g.attributes.position, seen = new Map();
    const jit = (i) => { const key = [q.getX(i), q.getY(i), q.getZ(i)].map((n) => n.toFixed(3)).join(); if (!seen.has(key)) seen.set(key, 1 + (this.r() - 0.5) * 2 * rough); const k = seen.get(key); return V(x + q.getX(i) * k * sx, y + q.getY(i) * k * sy, z + q.getZ(i) * k * sz); };
    return this.smooth(() => { for (let i = 0; i < q.count; i += 3) this.tri(jit(i), jit(i + 1), jit(i + 2), col, 1); });
  }
  // Four roof slopes between an outer and an inner rectangle: sagging, with corners that lift.
  slopes(x, y, z, W0, D0, W1, D1, h, col, { curve = 1.35, lift = 0.35, thick = 0.14, under = MAT.planksDark, edge = null, nx = 10, nt = 5, sides = [0, 1, 2, 3] } = {}) {
    if (W0 > 1.4) this.lids.push({ inv: this.m.clone().invert(), x, y, z, W0, D0, W1, D1, h, curve, thick });
    const s = col.s, P = (side, u, t, dn) => { const W = W0 + (W1 - W0) * t, D = D0 + (D1 - D0) * t, yy = y + h * Math.pow(t, curve) + lift * Math.pow(Math.abs(u), 3.2) * (1 - t) * (1 - t) - dn; return side === 0 ? V(x + u * W, yy, z + D) : side === 1 ? V(x + W, yy, z - u * D) : side === 2 ? V(x - u * W, yy, z - D) : V(x - W, yy, z + u * D); };
    for (const k of sides) {
      const run = Math.hypot(k % 2 ? W0 - W1 : D0 - D1, h), w = k % 2 ? D0 : W0, w1 = k % 2 ? D1 : W1, uv = (u, t) => [u * (w + (w1 - w) * t) * s, t * run * s];
      this.smooth(() => { for (let i = 0; i < nx; i++) for (let j = 0; j < nt; j++) { const a = (i / nx) * 2 - 1, b = ((i + 1) / nx) * 2 - 1, c = j / nt, d = (j + 1) / nt; this.quad(P(k, a, c, 0), P(k, b, c, 0), P(k, b, d, 0), P(k, a, d, 0), col, [uv(a, c), uv(b, c), uv(b, d), uv(a, d)]); } });
      if (under) this.smooth(() => { for (let i = 0; i < nx; i++) { const a = (i / nx) * 2 - 1, b = ((i + 1) / nx) * 2 - 1; for (const [c, d] of [[0, 0.5], [0.5, 1]]) this.quad(P(k, b, c, thick), P(k, a, c, thick), P(k, a, d, thick), P(k, b, d, thick), under); } });
      for (let i = 0; i < nx; i++) { const a = (i / nx) * 2 - 1, b = ((i + 1) / nx) * 2 - 1; this.quad(P(k, a, 0, thick), P(k, b, 0, thick), P(k, b, 0, 0), P(k, a, 0, 0), edge || col); }
    }
    return P;
  }
  // Hip-and-gable tiled roof with ridges, end tiles and rafters.
  tiled(x, y, z, w, d, h, { over = 1.1, lift = 0.35, col = MAT.tile, gable = MAT.plaster, wood = MAT.beamDark, small = false } = {}) {
    const W0 = w / 2 + over, D0 = d / 2 + over, h1 = h * 0.42, W1 = w / 2 - 0.35, D1 = Math.max(0.5, d * 0.3), cap = tint(MAT.lacquer, 0x40484d), P = this.slopes(x, y, z, W0, D0, W1, D1, h1, col, { lift, edge: tint(MAT.beamDark, 0x33383b), thick: 0.16 });
    const g = 0.35, H = h - h1; if (W0 > 1.4) this.lids.push({ inv: this.m.clone().invert(), x, y: y + h1, z, W0: W1 + g, D0: D1, W1: W1 + g - 0.01, D1: 0.05, h: H, curve: 1.18, thick: 0.16 }); // upper gable
    for (const f of [1, -1]) this.smooth(() => { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const q = (t) => [y + h1 + H * Math.pow(t, 1.18), z + f * D1 * (1 - t)], X = (u) => x + f * (u * 2 - 1) * (W1 + g), [ya, za] = q(j / 4), [yb, zb] = q((j + 1) / 4), L = Math.hypot(D1, H) * col.s; this.quad(V(X(i / 4), ya, za), V(X((i + 1) / 4), ya, za), V(X((i + 1) / 4), yb, zb), V(X(i / 4), yb, zb), col, [[X(i / 4) * col.s, (j / 4) * L], [X((i + 1) / 4) * col.s, (j / 4) * L], [X((i + 1) / 4) * col.s, ((j + 1) / 4) * L], [X(i / 4) * col.s, ((j + 1) / 4) * L]]); } });
    for (const f of [1, -1]) { const X = x + f * (W1 - 0.02), a = V(X, y + h1, z + f * D1 * 0.94), b = V(X, y + h1, z - f * D1 * 0.94), c = V(X, y + h - 0.12, z); this.tri(a, b, c, gable); for (const e of [a, b]) this.rod(V(x + f * (W1 + g), e.y, e.z * 1), V(x + f * (W1 + g), c.y + 0.05, z), small ? 0.05 : 0.09, wood, 4); this.box(X + f * 0.03, y + h1 + H * 0.25, z, 0.06, H * 0.12, D1 * 1.1, wood); }
    const rr = small ? 0.11 : 0.17; this.box(x, y + h - 0.06, z, (W1 + g) * 2, rr * 1.7, rr * 1.7, cap); this.tube([V(x - W1 - g - 0.05, y + h + rr * 1.7, z), V(x + W1 + g + 0.05, y + h + rr * 1.7, z)], rr * 0.9, 7, cap); for (const f of [1, -1]) this.blob(x + f * (W1 + g + 0.02), y + h + rr, z, rr * 2, cap, 1.25, 0.08, 1, 0.45, 1);
    for (const [k, u] of [[0, 1], [0, -1], [2, 1], [2, -1]]) { const pts = []; for (let i = 0; i <= 5; i++) { const q = P(k, u, i / 5, 0); q.y += 0.04; pts.push(q); } this.tube(pts, rr * 0.72, 6, cap); }
    if (!small) for (const k of [0, 1, 2, 3]) { const L = k % 2 ? D0 : W0, n = Math.max(3, Math.round(L * 2 / 0.55)); for (let i = 1; i < n; i++) { const u = (i / n) * 2 - 1, a = P(k, u, 0.02, 0.2), b = P(k, u * 0.96, 0.62, 0.22); this.rod(a, b, 0.045, wood, 4); } }
    return this;
  }
  // Steep farmhouse thatch: half a metre thick at the eaves, bound along the ridge.
  thatched(x, y, z, w, d, h, { over = 1, thick = 0.42, col = MAT.thatch } = {}) {
    const W0 = w / 2 + over, D0 = d / 2 + over, W1 = w * 0.3; this.slopes(x, y, z, W0, D0, W1, 0.16, h, col, { curve: 0.94, lift: -0.12, thick, under: tint(MAT.thatchOld, 0x4b4030), edge: tint(MAT.thatch, 0x7e6840), nx: 8, nt: 4 });
    this.tube([V(x - W1 - 0.25, y + h, z), V(x, y + h + 0.05, z), V(x + W1 + 0.25, y + h, z)], [0.3, 0.33, 0.3], 8, tint(MAT.bark, 0x5d4c3c)); const n = Math.max(3, Math.round(W1 * 2 / 0.8)); for (let i = 0; i <= n; i++) { const X = x - W1 + (i / n) * W1 * 2; for (const f of [1, -1]) this.rod(V(X, y + h - 0.42, z + f * 0.55), V(X, y + h + 0.52, z - f * 0.2), 0.055, MAT.beamGrey, 5); }
    for (const f of [1, -1]) this.rod(V(x - W1 - 0.35, y + h + 0.14, z + f * 0.3), V(x + W1 + 0.35, y + h + 0.14, z + f * 0.3), 0.05, MAT.bamboo, 5);
    return this;
  }
  geometry() {
    const n = this.p.length / 3, N = new Float32Array(n * 3), acc = new Map(), P = this.p, K = (i) => `${this.g[i]}|${Math.round(P[i * 3] * 500)}|${Math.round(P[i * 3 + 1] * 500)}|${Math.round(P[i * 3 + 2] * 500)}`;
    for (let i = 0; i < n; i += 3) { const j = i * 3; _a.set(P[j + 3] - P[j], P[j + 4] - P[j + 1], P[j + 5] - P[j + 2]); _b.set(P[j + 6] - P[j], P[j + 7] - P[j + 1], P[j + 8] - P[j + 2]); _n.crossVectors(_a, _b); const sm = this.g[i]; if (!sm) _n.normalize(); for (let k = 0; k < 3; k++) { N[j + k * 3] = _n.x; N[j + k * 3 + 1] = _n.y; N[j + k * 3 + 2] = _n.z; if (sm) { const q = K(i + k), e = acc.get(q); if (e) { e[0] += _n.x; e[1] += _n.y; e[2] += _n.z; } else acc.set(q, [_n.x, _n.y, _n.z]); } } }
    for (let i = 0; i < n; i++) if (this.g[i]) { const e = acc.get(K(i)), l = Math.hypot(...e) || 1; N[i * 3] = e[0] / l; N[i * 3 + 1] = e[1] / l; N[i * 3 + 2] = e[2] / l; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2)); g.setAttribute('layer', new THREE.Float32BufferAttribute(this.l, 1));
    return g;
  }
  mesh(mat = solid, shadow = true) { const m = new THREE.Mesh(this.geometry(), mat); m.castShadow = m.receiveShadow = shadow; return m; }
}
export const lampGlow = { value: 0 };
const lit = { uniforms: { lampGlow }, key: 'lit', decl: 'uniform float lampGlow;', fragment: 'if(abs(uL.z-8.)<.5){totalEmissiveRadiance+=tc*vec3(1.,.62,.27)*lampGlow;}' };
export const solid = surface({ ...lit });
export const twoSided = surface({ ...lit, side: THREE.DoubleSide });
// Flames and lantern paper: brightness follows the hour.
export const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
