// Hulls, sails, sailing, and the lord's patrol boats.
import * as THREE from '../vendor/three.module.min.js';
import { Mesher, MAT, tint, solid, glow } from './mesher.js';
import { angDiff, clamp, damp, lerp, smooth } from './util.js';
import { height, waveAt } from './terrain.js';
import { surface, touch } from './gfx.js';
import { Person } from './people.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), M = MAT, flip = (p) => V(-p.x, p.y, p.z);
// Bow points to +z. o.rail(t) is the top edge from stern (0) to bow (1); keel, beam and plan give the rest.
function hull(m, L, B, o) {
  const n = 22, R = [0, 0.16, 0.34, 0.5, 0.62, 0.74, 0.87, 1], S = [], P = (t, v) => {
    const top = o.rail(t), y = lerp(o.keel + (t > 0.86 ? ((t - 0.86) / 0.14) ** 2 * o.fore : 0), top, v), sect = v < 0.5 ? Math.pow(Math.sin((v / 0.5) * 1.5708), 0.62) * 0.98 + 0.02 : 1 - o.tumble * ((v - 0.5) / 0.5) ** 1.6;
    const bow = t > 0.6 ? Math.pow(Math.max(0, 1 - Math.pow((t - 0.6) / 0.4, 2.3)), lerp(1.05, o.full, v)) : 1, st = t < 0.3 ? lerp(lerp(0.12, o.stern, Math.min(1, v * 1.7)), 1, smooth(0, 0.3, t)) : 1; return V((B / 2) * sect * bow * st, y, (t - 0.5) * L + (t < 0.2 ? -(1 - t / 0.2) * v * v * L * o.rake : 0) + (t > 0.8 ? ((t - 0.8) / 0.2) * v * v * L * 0.05 : 0)); };
  for (let i = 0; i <= n; i++) S.push(R.map((v) => P(i / n, v)));
  for (const f of [0, 1]) m.smooth(() => { for (let i = 0; i < n; i++) for (let k = 0; k < R.length - 1; k++) { const q = [S[i][k], S[i + 1][k], S[i + 1][k + 1], S[i][k + 1]], c = o.cols[k], s = c.s, u = (z, y) => [z * s, y * s], uv = [u(q[0].z, R[k] * o.girth), u(q[1].z, R[k] * o.girth), u(q[2].z, R[k + 1] * o.girth), u(q[3].z, R[k + 1] * o.girth)]; if (f) m.quad(...q.reverse(), c, uv.reverse()); else m.quad(...q.map(flip), c, uv); } });
  // the deck closes the hull from side to side; the inner side of the bulwarks stands on its edge
  const inside = (t, k) => { const lo = P(t, 0).y, d = (o.deck(t) - lo) / (o.rail(t) - lo), q = P(t, lerp(d, 1, k)); return V(Math.max(0, q.x - 0.14), q.y, q.z); };
  for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, A = [0, 0.33, 0.66, 1].map((k) => inside(a, k)), Z = [0, 0.33, 0.66, 1].map((k) => inside(b, k)), at = (q) => [q.z * 0.55, q.x * 0.55];
    for (let k = 0; k < 3; k++) { const q = [A[k], Z[k], Z[k + 1], A[k + 1]]; m.quad(...q, o.inner || M.planks); m.quad(...q.map(flip).reverse(), o.inner || M.planks); }
    const q = [flip(Z[0]), Z[0], A[0], flip(A[0])]; m.quad(...q, M.deck, q.map(at)); }
  const run = (v, r, c, out = 0.02, t0 = 0, t1 = 1) => { for (const f of [1, -1]) { const p = []; for (let i = 0; i <= 26; i++) { const q = P(lerp(t0, t1, i / 26), v); p.push(V(f * (q.x + out), q.y, q.z)); } m.tube(p, r, 6, c); } };
  for (const [v, r, c] of o.wales) run(v, r, c); run(1, o.cap || 0.09, o.capCol || M.beam, -0.05);
  for (let k = 0; k < R.length - 1; k++) m.quad(S[0][k], flip(S[0][k]), flip(S[0][k + 1]), S[0][k + 1], o.transom || o.cols[Math.min(k, 6)]); // flat stern
  const fore = (p) => V(p.x * 0.97, p.y, p.z + 0.12); for (let k = 0; k < R.length - 1; k++) m.quad(fore(S[0][k + 1]), fore(flip(S[0][k + 1])), fore(flip(S[0][k])), fore(S[0][k]), M.planks); // and its inner face, seen from the deck
  const e = S[0][R.length - 1]; m.tube([flip(e), V(0, e.y + (o.crown || 0.1), e.z), e], o.cap || 0.09, 6, o.capCol || M.beam);
  m.tube([P(1, 0), P(1, 0.4), P(1, 0.75), P(1, 1).add(V(0, o.stem || 0.4, 0.1))], [0.12, 0.16, 0.16, 0.14].map((r) => r * (B / 5.6)), 6, M.beamDark); return { P, run, S };
}
// Where the sea must not be drawn: half the breadth of each hull, by length (across) and height (up), one band per ship.
const BAND = { zeevalk: 0, sekibune: 1, nau: 2 }, PW = 96, PH = 32, plan = new Uint16Array(PW * PH * 3);
export const PLAN = new THREE.DataTexture(plan, PW, PH * 3, THREE.RedFormat, THREE.HalfFloatType); PLAN.minFilter = PLAN.magFilter = THREE.LinearFilter;
function sound(kind, P, L) { // the texture is filled when the ship is built
  const span = L * 0.62; let y0 = 99, y1 = -99; for (let i = 0; i <= 40; i++) { y0 = Math.min(y0, P(i / 40, 0).y); y1 = Math.max(y1, P(i / 40, 1).y); }
  for (let j = 0; j < PH; j++) { const y = lerp(y0, y1, j / (PH - 1)), row = (BAND[kind] * PH + j) * PW, line = []; for (let i = 0; i <= 160; i++) { const t = i / 160, a = P(t, 0).y, b = P(t, 1).y; line.push(P(t, clamp((y - a) / (b - a)))); }
    for (let i = 0, k = 0; i < PW; i++) { const z = ((i + 0.5) / PW * 2 - 1) * span; while (k < 159 && line[k + 1].z < z) k++; const p = line[k], q = line[k + 1], u = (z - p.z) / (q.z - p.z || 1); plan[row + i] = THREE.DataUtils.toHalfFloat(u < -0.01 || u > 1.01 ? 0 : lerp(p.x, q.x, clamp(u))); } }
  PLAN.needsUpdate = true; return [BAND[kind], span, y0, y1 - y0];
}
class Sails { // cloth hung from yards; every point remembers its yard so it can be furled
  constructor() { this.m = new Mesher(18); this.m.vary = 0.01; this.top = []; }
  mark(y) { while (this.top.length < this.m.p.length / 3) this.top.push(y); }
  square(x, y0, y1, z, w0, w1, belly, col = M.canvas, crest) { const n = 12, k = 9, P = (i, j) => { const u = i / n, v = j / k, w = lerp(w0, w1, v), roach = (1 - v) * (1 - v) * Math.sin(u * Math.PI) * (y1 - y0) * 0.09; return V(x + (u - 0.5) * w * (1 - 0.05 * Math.sin(v * Math.PI)), lerp(y0, y1, v) + roach, z + Math.pow(Math.sin(u * Math.PI), 0.75) * Math.sin(Math.min(1, (1 - v) * 0.85 + 0.12) * Math.PI) * belly); }; this.m.smooth(() => { for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) this.m.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), crest ? crest(i / n, j / k) || col : col, [[i / n * w0 * 0.32, j / k * (y1 - y0) * 0.32], [(i + 1) / n * w0 * 0.32, j / k * (y1 - y0) * 0.32], [(i + 1) / n * w0 * 0.32, (j + 1) / k * (y1 - y0) * 0.32], [i / n * w0 * 0.32, (j + 1) / k * (y1 - y0) * 0.32]]); }); this.mark(y1); for (const e of [0, 1]) this.m.tube([P(e * n, 0), P(e * n, 4), P(e * n, 9)], 0.028, 4, M.rope); this.mark(y1); }
  tri(a, b, c, belly) { const n = 8, P = (i, j) => { const u = i / n, v = (j / n) * u, p = V().copy(a).multiplyScalar(1 - u).addScaledVector(b, u - v).addScaledVector(c, v); p.x += Math.sin(u * 2.6) * Math.sin((j / n) * Math.PI) * belly; return p; }; const h = Math.max(a.y, b.y, c.y); this.m.smooth(() => { for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) this.m.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), M.canvas); }); this.mark(h); }
  mesh() { const g = this.m.geometry(); g.setAttribute('top', new THREE.Float32BufferAttribute(this.top, 1)); const furl = { value: 1 }; const s = new THREE.Mesh(g, surface({ side: THREE.DoubleSide, uniforms: { furl }, key: 'sail', vertex: 'float fk=(1.-furl);transformed.y=mix(transformed.y,top-.10-.32*abs(sin(position.x*2.1))*fk,fk);transformed.z+=sin((top-position.y)*5.+position.x*2.)*.16*fk;', lights: '#if NUM_DIR_LIGHTS>0\nreflectedLight.directDiffuse+=diffuseColor.rgb*directionalLights[0].color*max(-dot(normal,directionalLights[0].direction),0.)*vec3(.34,.30,.21);\n#endif' })); const old = s.material.onBeforeCompile; s.material.onBeforeCompile = (q) => { old(q); q.vertexShader = 'attribute float top;uniform float furl;\n' + q.vertexShader; }; s.castShadow = s.receiveShadow = true; s.furl = furl; return s; }
}
function mast(m, x, y0, y1, z, r, tops = []) { m.tube([V(x, y0, z), V(x, lerp(y0, y1, 0.5), z), V(x, y1, z)], [r, r * 0.8, r * 0.45], 9, M.beam); for (const y of tops) { m.cyl(x, y, z, r * 2.6, r * 3.6, r * 1.7, 12, M.planks).tube([V(x, y + r * 1.6, z), V(x, y + r * 1.9, z)], r * 3.7, 12, M.beamDark, false); for (let i = 0; i < 12; i++) { const p = (k, h) => V(x + Math.sin(k * Math.PI / 6) * r * 3.6, y + r * h, z + Math.cos(k * Math.PI / 6) * r * 3.6); m.quad(p(i + 1, 1.6), p(i, 1.6), p(i, 1.9), p(i + 1, 1.9), M.beamDark); } } }
const yard = (m, x, y, z, w, r) => { m.tube([V(x - w / 2, y, z), V(x, y + 0.02, z), V(x + w / 2, y, z)], [r * 0.45, r, r * 0.45], 7, M.beam); for (const f of [-1, 1]) m.rod(V(x + f * w * 0.46, y, z), V(x, y + w * 0.32, z), 0.014, M.rope, 3); };
function shrouds(m, x, z, y0, y1, dz, n = 4, r = 0.02) { for (const f of [-1, 1]) { const a = []; for (let i = 0; i < n; i++) a.push([V(f * x, y0, z - dz * 0.2 - i * (dz / n)), V(f * 0.12, y1, z)]); for (const [p, q] of a) m.rod(p, q, r, M.rope, 3); for (let k = 1; k < 13; k++) { const t = k / 14, p = V().lerpVectors(a[0][0], a[0][1], t), q = V().lerpVectors(a[n - 1][0], a[n - 1][1], t); m.rod(p, q, r * 0.6, M.rope, 3); } } }
const windowRow = (m, y, z, w, h, n, ry = Math.PI, gild = tint(M.beam, 0xb98a3c)) => { for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * (w / n); m.box(x, y - 0.06, z - 0.02, (w / n) * 0.82, h + 0.12, 0.1, gild).pane(x, y, z - 0.08, (w / n) * 0.66, h, ry, 1, tint(M.shoji, 0xffd9a0)); } };
const cask = (m, x, y, z, r = 0.3, h = 0.75) => { m.tube([V(x, y, z), V(x, y + h / 2, z), V(x, y + h, z)], [r * 0.88, r, r * 0.9], 10, tint(M.beam, 0x86684a)); for (const q of [0.16, 0.78]) m.tube([V(x, y + h * q, z), V(x, y + h * (q + 0.06), z)], r * 1.02, 10, M.iron, false); };
const step = (a, b, t) => smooth(a, b, t);

export function makeShip(kind, manned = true) {
  const g = new THREE.Group(), m = new Mesher(17), s = new Sails(), l = new Mesher(19); m.vary = 0.05; const crew = []; let size, form;
  const lantern = (x, y, z, k = 1) => { l.cyl(x, y, z, 0.17 * k, 0.23 * k, 0.5 * k, 8, 0xffcf7a); m.cyl(x, y - 0.1 * k, z, 0.1 * k, 0.2 * k, 0.1 * k, 8, M.iron).cyl(x, y + 0.5 * k, z, 0.28 * k, 0.05 * k, 0.22 * k, 8, M.iron); for (let i = 0; i < 6; i++) { const a = i * 1.047; m.rod(V(x + Math.cos(a) * 0.19 * k, y, z + Math.sin(a) * 0.19 * k), V(x + Math.cos(a) * 0.24 * k, y + 0.5 * k, z + Math.sin(a) * 0.24 * k), 0.012 * k, M.iron, 3); } };
  if (kind === 'zeevalk') { // a small Dutch trader, two years out and storm-worn
    const L = 19, B = 5.6, ochre = tint(M.hull, 0xa9813f), green = tint(M.hull, 0x3f5a49), oak = tint(M.hull, 0x76553a), low = tint(M.hullDark, 0x3b332c), rail = (t) => 2.55 + 1.75 * step(0.34, 0.27, t) + 0.5 * step(0.12, 0, t) + 0.95 * step(0.78, 0.84, t) + 0.35 * step(0.9, 1, t), deck = (t) => 1.55 + 1.85 * step(0.315, 0.3, t) + 0.95 * step(0.8, 0.815, t);
    const h = form = hull(m, L, B, { rail, deck, keel: -2.2, fore: 1.6, stern: 0.7, rake: 0.05, full: 0.5, tumble: 0.16, girth: 5.4, cols: [low, low, low, oak, oak, oak, ochre], wales: [[0.5, 0.1, M.beamDark], [0.66, 0.09, M.beamDark], [0.86, 0.06, tint(M.beam, 0x8c6a34)]], transom: oak, crown: 0.75, capCol: tint(M.beam, 0x8b6a45) });
    const zs = -L / 2 - 0.9; windowRow(m, 2.75, zs - 0.0, 3.3, 0.72, 4); m.box(0, 2.42, zs - 0.12, 3.7, 0.14, 0.22, ochre).box(0, 3.62, zs - 0.12, 3.6, 0.14, 0.22, ochre).box(0, 3.8, zs - 0.1, 3.2, 0.95, 0.1, green, 0.86, 1); for (const f of [-1, 1]) m.tube([V(f * 1.95, 1.6, zs + 0.2), V(f * 1.98, 3, zs - 0.05), V(f * 1.75, 4.6, zs - 0.12)], [0.1, 0.13, 0.08], 6, ochre);
    const gilt = tint(M.brass, 0xc79a45); m.at(0, 4.28, zs - 0.18, 0, () => { m.blob(0, 0, 0, 0.17, gilt, 1.5, 0.05, 1, 0.8, 0.4).blob(0.06, 0.3, -0.02, 0.09, gilt, 1, 0.03, 1, 1, 0.6); for (const f of [-1, 1]) for (let i = 0; i < 5; i++) m.rod(V(f * 0.1, 0.12 - i * 0.05, 0), V(f * (0.95 - i * 0.13), 0.28 - i * 0.13, 0), 0.035, gilt, 4); }); // a falcon with open wings
    m.box(0, -1.9, zs + 0.15, 0.16, 4.3, 0.75, M.planksDark).box(0, 2.0, zs + 0.0, 0.3, 0.16, 0.5, M.iron);
    m.box(0, 1.55, 1.2, 1.7, 0.22, 2, M.beam); for (let i = 0; i < 6; i++) m.box(-0.62 + i * 0.25, 1.78, 1.2, 0.07, 0.05, 1.8, M.beamDark).box(0, 1.785, 0.45 + i * 0.3, 1.5, 0.05, 0.07, M.beamDark); cask(m, 1.6, 1.55, 2.9); cask(m, 1.05, 1.55, 3.25); cask(m, 1.75, 1.55, 3.6, 0.26, 0.66); cask(m, -1.8, 1.55, -1.6);
    m.box(0, 1.55, -3.35, 3.9, 1.85, 0.12, M.planks).box(-0.9, 1.6, -3.27, 0.85, 1.6, 0.06, M.planksDark).box(0.9, 2.1, -3.27, 0.6, 0.6, 0.05, M.beamDark).pane(0.9, 2.14, -3.23, 0.5, 0.52, 0, 1, tint(M.shoji, 0xffd9a0)); for (let i = 0; i < 6; i++) m.box(1.75, 1.6 + i * 0.3, -3.1 + -0.02 * i, 0.6, 0.06, 0.2, M.planks); // cabin front and ladder
    m.box(0, 3.4, -8.2, 0.5, 0.95, 0.5, M.beam).rod(V(0, 4.25, -9.5), V(0, 4.45, -7.3), 0.055, M.beam, 6); for (const f of [-1, 1]) for (let i = 0; i < 6; i++) { const q = h.P(0.02 + i * 0.047, 1); m.box(f * (q.x - 0.12), deck(0.1), q.z, 0.08, q.y - deck(0.1), 0.08, M.beam); }
    for (const q of [-2.5, 0, 2.5]) for (const k of [-1, 1]) { m.box(k * 2.6, 1.38, q, 0.14, 0.62, 0.72, M.beamDark).tube([V(k * 1.9, 1.75, q), V(k * 3.15, 1.7, q)], [0.17, 0.13], 9, M.iron).tube([V(k * 3.1, 1.7, q), V(k * 3.22, 1.7, q)], 0.165, 9, M.iron); m.box(k * 2.62, 2.05, q, 0.08, 0.5, 0.74, tint(M.planks, 0x8e3b28)); }
    mast(m, 0, 0, 14.6, 0.9, 0.23, [9]); mast(m, 0, 1, 12.2, 6.2, 0.19, [7.8]); mast(m, 0, 2, 9.4, -5.4, 0.14); m.tube([V(0, 2.9, 8.2), V(0, 5.1, 13.6)], [0.16, 0.07], 7, M.beam);
    yard(m, 0, 8.75, 1.15, 7, 0.12); yard(m, 0, 13.2, 1.1, 4.4, 0.08); yard(m, 0, 7.55, 6.42, 5.6, 0.1); yard(m, 0, 11.2, 6.4, 3.6, 0.07);
    s.square(0, 3.9, 8.6, 1.35, 6.7, 6.4, 1.5); s.square(0, 9.2, 13.1, 1.25, 5.9, 3.9, 1.1); s.square(0, 3.8, 7.45, 6.55, 5.5, 5.2, 1.2); s.square(0, 7.95, 11.1, 6.5, 4.8, 3.2, 0.9); s.tri(V(0.12, 4.9, -2.6), V(0.12, 8.9, -6.6), V(0.12, 4.9, -8.6), 0.55); m.rod(V(0.1, 4.6, -2.2), V(0.1, 9.6, -7.3), 0.07, M.beam, 6);
    shrouds(m, 2.62, 0.6, 2.3, 9, 2.2, 5); shrouds(m, 2.3, 5.9, 2.6, 7.8, 1.6, 4); shrouds(m, 2.1, -5.7, 4.3, 7.8, 1.2, 3); for (const [a, b] of [[V(0, 14.4, 0.9), V(0, 7.9, 6.2)], [V(0, 9, 0.9), V(0, 2.8, 6.6)], [V(0, 12, 6.2), V(0, 5, 13.4)], [V(0, 7.8, 6.2), V(0, 3.9, 10.8)], [V(0, 9.2, -5.4), V(0, 2.4, 0.6)]]) m.rod(a, b, 0.02, M.rope, 3);
    m.rod(V(0, 14.5, 0.9), V(0, 16, 0.9), 0.035, M.beam); const fl = (y, c) => s.m.smooth(() => { for (let i = 0; i < 6; i++) { const f = (x) => Math.sin(x * 3.6) * 0.12 * x, a = i * 0.26, b = a + 0.26; for (const q of [0, 1]) { const Q = [V(f(a), y, 0.86 - a), V(f(b), y, 0.86 - b), V(f(b), y + 0.3, 0.86 - b), V(f(a), y + 0.3, 0.86 - a)]; s.m.quad(...(q ? Q.reverse() : Q), c); } } }); // streams aft
    fl(15.55, tint(M.cloth, 0xc25f2c)); fl(15.25, tint(M.cloth, 0xe8e0cc)); fl(14.95, tint(M.cloth, 0x2d5080)); s.mark(99); lantern(0, 5.55, zs + 0.05, 1.15); m.rod(V(0, 4.9, zs + 0.1), V(0, 5.5, zs + 0.05), 0.04, M.iron); size = { L, B };
    crew.push(['pilot', 0.42, 3.42, -7.35, 0]);
  } else if (kind === 'nau') { // the great black ship from Macau
    const L = 44, B = 12.5, black = tint(M.hullDark, 0x2b2522), tar = tint(M.hullDark, 0x1b1716), brown = tint(M.hull, 0x4a3527), gold = tint(M.beam, 0xb98c3e), rail = (t) => 6.2 + 3.6 * step(0.42, 0.37, t) + 3.1 * step(0.24, 0.2, t) + 0.8 * step(0.1, 0, t) + 3.7 * step(0.76, 0.81, t) + 0.8 * step(0.9, 1, t), deck = (t) => 4.9 + 3.7 * step(0.375, 0.365, t) + 3.1 * step(0.215, 0.205, t) + 3.6 * step(0.785, 0.795, t);
    form = hull(m, L, B, { rail, deck, keel: -4.4, fore: 4, stern: 0.66, rake: 0.08, full: 0.45, tumble: 0.3, girth: 13, cols: [tar, tar, tar, black, black, black, brown], wales: [[0.42, 0.2, tar], [0.52, 0.2, tar], [0.64, 0.17, gold], [0.8, 0.13, gold]], transom: black, cap: 0.17, capCol: gold, crown: 1.2, stem: 1.5 });
    const zs = -L / 2 - 3.4; for (const [y, w, n] of [[4.3, 6.2, 5], [6.9, 6.4, 5], [9.4, 5.8, 5]]) { windowRow(m, y, zs + (y > 6 ? 0.25 : 0.7) - (y > 8 ? 0.45 : 0), w, 1.35, n, Math.PI, gold); m.box(0, y - 0.55, zs - 0.15 + (y > 8 ? -0.3 : 0.2), w + 1.3, 0.24, 0.95, gold); for (let i = 0; i < 17; i++) m.box((i / 16 - 0.5) * (w + 1.1), y - 0.35, zs - 0.5 + (y > 8 ? -0.3 : 0.2), 0.09, 0.62, 0.09, gold); m.box(0, y + 0.25, zs - 0.5 + (y > 8 ? -0.3 : 0.2), w + 1.3, 0.12, 0.14, gold); } m.box(0, 11.2, zs + 0.1, 5.4, 2.2, 0.3, brown, 0.7, 1).box(-0.18, 11.7, zs - 0.12, 0.36, 1.5, 0.12, gold).box(0, 12.3, zs - 0.12, 1.2, 0.36, 0.12, gold);
    m.box(0, -4.2, zs + 2.2, 0.4, 10, 1.6, tar); for (const [q0, q1, y] of [[-10, 9, 1.55], [-8, 7, 4.05]]) for (let q = q0; q <= q1; q += 3) for (const k of [-1, 1]) m.at(k * (y < 3 ? 6.18 : 5.95), y, q, 0, () => { m.box(0, 0, 0, 0.35, 0.95, 1, tint(M.lacquer, 0x100d0c)); m.box(k * 0.35, 0.95, 0, 0.75, 0.1, 1.05, tint(M.planks, 0x9b3526)); m.tube([V(0, 0.45, 0), V(k * 0.95, 0.45, 0)], [0.24, 0.19], 8, M.iron); });
    m.box(0, 4.9, -5.6, 8.6, 3.75, 0.25, brown).box(0, 8.6, -12.7, 7, 3.1, 0.25, brown).box(0, 4.9, 13.1, 8, 3.6, 0.25, brown); for (const x of [-2.4, 2.4]) m.box(x, 5, -5.42, 1.1, 2.3, 0.1, tint(M.planks, 0x7c2f22)).box(x, 8.7, -12.52, 1, 2.1, 0.1, tint(M.planks, 0x7c2f22)); m.box(0, 4.9, 2.6, 4, 0.4, 5, M.beam); for (let i = 0; i < 9; i++) m.box(-1.7 + i * 0.42, 5.3, 2.6, 0.12, 0.07, 4.8, M.beamDark); cask(m, 3.6, 4.9, 5, 0.5, 1.2); cask(m, 4.3, 4.9, 6.2, 0.5, 1.2); cask(m, -3.8, 4.9, 7, 0.5, 1.2);
    mast(m, 0, 1, 33, 1.5, 0.62, [18.5, 27]); mast(m, 0, 1, 27, 14.5, 0.5, [16]); mast(m, 0, 6, 23, -13.5, 0.36, [17]); m.tube([V(0, 8.8, 19), V(0, 15.4, 32)], [0.42, 0.16], 8, M.beam); for (const [z, y, w] of [[1.5, 17.6, 17], [1.5, 26.2, 11], [14.5, 15.4, 14], [14.5, 22.6, 9]]) yard(m, 0, y, z + 0.6, w, 0.22);
    const roll = (y, z, w) => { for (let q = -w / 2 + 0.4; q < w / 2 - 0.4; q += 0.8) s.m.blob(q + 0.2, y - 0.3, z, 0.44, tint(M.canvas, 0xd2c5a6), 0.82, 0.1, 1, 1.25, 1); s.mark(99); }; roll(26.2, 2.1, 10); roll(15.4, 15.1, 13); roll(22.6, 15.1, 8); s.square(0, 9.5, 17.4, 2.4, 15.6, 15, 2.6, M.canvas, (u, v) => ((Math.abs(u - 0.46) < 0.045 && v > 0.12 && v < 0.85) || (Math.abs(v - 0.5) < 0.07 && u > 0.2 && u < 0.75) ? tint(M.canvas, 0xa8402c) : null));
    shrouds(m, 5.9, 1, 6, 18.5, 6.5, 8, 0.045); shrouds(m, 5.3, 14, 9.6, 16, 4.4, 6, 0.045); shrouds(m, 4.2, -13.8, 12.6, 17, 3, 4, 0.04); shrouds(m, 1.9, 1.5, 19, 27, 0.4, 3, 0.03); for (const [a, b] of [[V(0, 32.5, 1.5), V(0, 16, 14.5)], [V(0, 18.5, 1.5), V(0, 9.5, 14)], [V(0, 26.5, 14.5), V(0, 15, 31)], [V(0, 16, 14.5), V(0, 11.5, 24)], [V(0, 22.5, -13.5), V(0, 5.6, 0.5)]]) m.rod(a, b, 0.05, M.rope, 4); for (const [y, z, w, c] of [[33, 1.5, 2.6, 0xe9e2d0], [27, 14.5, 2, 0xa8402c], [23, -13.5, 2, 0xe9e2d0]]) { s.m.box(0, y - 1.3, z - w / 2, 0.03, 1.2, w, tint(M.cloth, c)); s.mark(99); }
    for (const x of [-2.6, 0, 2.6]) { lantern(x, 13.2, zs - 0.05, 2.3); m.rod(V(x, 12, zs + 0.2), V(x, 13.1, zs - 0.05), 0.08, M.iron); } size = { L, B };
  } else { // sekibune: fast, flat, with plank shields along both sides
    const L = 14, B = 3.4, wood = tint(M.hull, 0x8c6b4b), dark = tint(M.hull, 0x4a372b), rail = (t) => 1.0 + 0.55 * (t - 0.35) ** 2 * 2 + 1.35 * step(0.84, 1, t) + 0.4 * step(0.12, 0, t), deck = () => 0.72; form = hull(m, L, B, { rail, deck, keel: -0.9, fore: 0.9, stern: 0.72, rake: 0.05, full: 0.62, tumble: 0.02, girth: 2.2, cols: [dark, dark, dark, wood, wood, wood, wood], wales: [[0.6, 0.06, M.beamDark]], cap: 0.07, crown: 0.02, stem: 0.9 });
    m.box(0, 0.72, -0.9, 3.0, 0.16, 8.6, M.beam); for (const k of [-1, 1]) for (let i = 0; i < 9; i++) { const z = -4.75 + i * 0.96; m.at(k * 1.62, 0.82, z, 0, () => { m.box(0, 0, 0, 0.07, 1.25, 0.9, i % 2 ? M.planks : tint(M.planks, 0x7e614a)).box(k * 0.045, 0.72, 0, 0.03, 0.2, 0.09, tint(M.lacquer, 0x0d0b0a)).box(k * 0.02, 1.2, 0, 0.1, 0.09, 0.96, M.beamDark); }); } for (const z of [-5.25, 3.9]) m.box(0, 0.82, z, 3.2, 1.25, 0.08, M.planks).box(0, 2.0, z, 3.3, 0.09, 0.12, M.beamDark);
    m.box(0, 2.02, -0.7, 2.6, 0.1, 9, M.deck); for (let q = -4.6; q <= 3; q += 1.27) for (const k of [-1, 1]) m.at(k * 1.66, 0.62, q, 0, () => m.rod(V(-k * 0.3, 0.12, 0), V(k * 2.1, -0.95, -0.35), 0.045, M.beamGrey, 5).box(k * 2.35, -1.2, -0.42, 0.5, 0.05, 0.2, M.planks));
    mast(m, 0, 0.8, 8.4, 0.6, 0.14); yard(m, 0, 7.6, 0.8, 4.4, 0.08); const cloth = tint(M.cloth, 0xe6dcc4), bl = tint(M.cloth, 0x2b4c74); s.square(0, 3.3, 7.5, 0.95, 4.1, 4.0, 0.85, tint(M.canvas, 0xe0d6bd), (u, v) => (Math.hypot((u - 0.46) * 4.1, (v - 0.5) * 4.2) < 0.95 ? tint(M.canvas, 0x2b4c74) : null)); for (const f of [-1, 1]) { m.rod(V(f * 1.5, 1.9, -1.4), V(0, 7.6, 0.6), 0.018, M.rope, 3).rod(V(f * 1.95, 3.35, 1.05), V(f * 1.5, 1.95, -3), 0.014, M.rope, 3); } m.rod(V(0, 8.2, 0.6), V(0, 2.7, 6.9), 0.02, M.rope, 3);
    for (const [x, z] of [[1.4, -4.9], [-1.4, -4.9]]) { m.rod(V(x, 2, z), V(x, 5.2, z), 0.035, M.bamboo, 5); s.m.smooth(() => { for (let i = 0; i < 5; i++) { const f = (y) => Math.sin(y * 3 + x) * 0.07, a = 5.1 - i * 0.5, b = a - 0.5; for (const q of [0, 1]) { const Q = [V(x, b, z + f(b)), V(x + 0.55, b, z + f(b) * 1.6), V(x + 0.55, a, z + f(a) * 1.6), V(x, a, z + f(a))]; s.m.quad(...(q ? Q.reverse() : Q), i === 1 ? cloth : bl); } } }); s.mark(99); }
    m.box(0, 2.1, 4.6, 0.16, 0.5, 0.16, M.beamDark); lantern(0, 2.65, 4.6, 0.9); size = { L, B }; if (!touch) crew.push(['guard', 0.55, 2.12, 2.6, 0.2], ['camp', -0.5, 2.12, -3.2, -0.3]);
  }
  g.add(m.mesh(solid)); const sails = s.mesh(); g.add(sails); const lamp = new THREE.Mesh(l.geometry(), glow); g.add(lamp);
  const men = (manned ? crew : []).map(([k, x, y, z, ry]) => { const p = new Person(k, 0, 0, ry); Object.assign(p, { x, y, z, aboard: true }); p.pose(0); g.add(p.group); return p; });
  return { g, sails, lantern: lamp, men, dry: sound(kind, form.P, size.L), ...size };
}

export class Boat {
  constructor(kind, x, z, h) { Object.assign(this, makeShip(kind), { kind, x, z, h, v: 0, sail: 0, rud: 0, hull: 10, roll: 0, sink: 0, cool: 0 }); this.float(0, 1, 0); }
  float(t, amp, dt) { // ride the same waves the water shader draws
    const s = Math.sin(this.h), c = Math.cos(this.h), a = this.L * 0.36, w = (dx, dz) => waveAt(this.x + dx, this.z + dz, t) * amp;
    const f = w(s * a, c * a), b = w(-s * a, -c * a), l = w(c * this.B * 0.45, -s * this.B * 0.45), r = w(-c * this.B * 0.45, s * this.B * 0.45);
    this.roll = damp(this.roll, Math.atan2(l - r, this.B) * 0.8 - this.rud * this.v * 0.012, 3, dt || 1);
    this.g.position.set(this.x, (f + b) / 2 + 0.25 - this.sink * 7, this.z); this.g.rotation.set(-Math.atan2(f - b, a * 2) + this.sink * 0.5, this.h, this.roll + this.sink * 0.8, 'YXZ');
    for (const p of this.men) { p.b.root.rotation.z = -this.roll * 0.7; }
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
