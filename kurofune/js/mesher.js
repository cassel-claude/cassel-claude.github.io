// Builds low-poly models from code: every house, ship and person is a list of coloured triangles.
import * as THREE from '../vendor/three.module.min.js';
import { rng } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const INK = { // mineral pigments from Momoyama-period folding screens
  gold: 0xd9b45a, goldPale: 0xecd9a0, azurite: 0x1f4e79, malachite: 0x4f7f57, vermilion: 0xc8402a, lacquer: 0x241d1b,
  plaster: 0xeae3d2, timber: 0x5a4130, timberDark: 0x3b2b22, thatch: 0xa8874f, tile: 0x4a5257, stone: 0x8d8a80, stoneDark: 0x6d6b64,
  straw: 0xc9a860, skin: 0xd9a57e, skinPale: 0xe6bd9c, hair: 0x1f1a1a, canvas: 0xe8dcc0, earth: 0x9a7b55,
};

export class Mesher {
  constructor(seed = 1) { this.p = []; this.c = []; this.m = new THREE.Matrix4(); this.r = rng(seed); this.vary = 0.07; }
  at(x, y, z, ry, fn, rx = 0, rz = 0) {
    const old = this.m.clone();
    this.m.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z));
    fn(this);
    this.m.copy(old);
    return this;
  }
  tri(a, b, c, col, k) {
    if (k === undefined) k = 1 + (this.r() - 0.5) * this.vary * 2;
    const q = _c.set(col);
    for (const v of [a, b, c]) {
      _v.copy(v).applyMatrix4(this.m);
      this.p.push(_v.x, _v.y, _v.z);
      this.c.push(q.r * k, q.g * k, q.b * k);
    }
    return this;
  }
  quad(a, b, c, d, col) {
    const k = 1 + (this.r() - 0.5) * this.vary * 2;
    return this.tri(a, b, c, col, k).tri(a, c, d, col, k);
  }
  // y is the underside; top can be scaled for battered stone walls and tapered posts.
  box(x, y, z, w, h, d, col, tw = 1, td = tw) {
    const a = w / 2, b = d / 2, A = a * tw, B = b * td, t = y + h;
    const p = [V(x - a, y, z - b), V(x + a, y, z - b), V(x + a, y, z + b), V(x - a, y, z + b),
      V(x - A, t, z - B), V(x + A, t, z - B), V(x + A, t, z + B), V(x - A, t, z + B)];
    this.quad(p[4], p[7], p[6], p[5], col).quad(p[0], p[1], p[2], p[3], col);
    this.quad(p[3], p[2], p[6], p[7], col).quad(p[1], p[0], p[4], p[5], col);
    return this.quad(p[2], p[1], p[5], p[6], col).quad(p[0], p[3], p[7], p[4], col);
  }
  cyl(x, y, z, r0, r1, h, seg, col) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
      const p = (r, t, yy) => V(x + Math.sin(t) * r, yy, z + Math.cos(t) * r);
      if (r1 > 0.001) this.quad(p(r0, a, y), p(r0, b, y), p(r1, b, y + h), p(r1, a, y + h), col).tri(V(x, y + h, z), p(r1, a, y + h), p(r1, b, y + h), col);
      else this.tri(p(r0, a, y), p(r0, b, y), V(x, y + h, z), col);
      if (r0 > 0.001) this.tri(V(x, y, z), p(r0, b, y), p(r0, a, y), col);
    }
    return this;
  }
  blob(x, y, z, r, col, sy = 1, rough = 0.18, detail = 1) {
    const g = new THREE.IcosahedronGeometry(r, detail), q = g.attributes.position, seen = new Map();
    const jit = (i) => {
      const key = [q.getX(i), q.getY(i), q.getZ(i)].map((n) => n.toFixed(3)).join();
      if (!seen.has(key)) seen.set(key, 1 + (this.r() - 0.5) * 2 * rough);
      const k = seen.get(key);
      return V(x + q.getX(i) * k, y + q.getY(i) * k * sy, z + q.getZ(i) * k);
    };
    for (let i = 0; i < q.count; i += 3) this.tri(jit(i), jit(i + 1), jit(i + 2), col);
    return this;
  }
  // Hipped roof with the concave sweep and lifted corners of temple and castle roofs.
  roof(x, y, z, w, d, h, col, { over = 0.9, ridge = 0.45, lift = 0.35, curve = 1.45, steps = 4, cap = INK.lacquer } = {}) {
    const W = w / 2 + over, D = d / 2 + over, ring = [];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, a = W + (w / 2 * ridge - W) * t, b = D + (0.06 - D) * t;
      const yy = y + h * Math.pow(t, curve), up = lift * (1 - t) * (1 - t);
      ring.push([V(x - a, yy + up, z - b), V(x, yy, z - b), V(x + a, yy + up, z - b), V(x + a, yy, z),
        V(x + a, yy + up, z + b), V(x, yy, z + b), V(x - a, yy + up, z + b), V(x - a, yy, z)]);
    }
    for (let s = 0; s < steps; s++) for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      this.quad(ring[s][j], ring[s][i], ring[s + 1][i], ring[s + 1][j], col);
    }
    const u = V(x, y + 0.25, z);
    for (let i = 0; i < 8; i++) this.tri(ring[0][i], ring[0][(i + 1) % 8], u, INK.timberDark);
    return this.box(x, y + h - 0.12, z, w * ridge + 0.3, 0.3, 0.34, cap);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    return g;
  }
  mesh(mat = solid, shadow = true) {
    const m = new THREE.Mesh(this.geometry(), mat);
    m.castShadow = m.receiveShadow = shadow;
    return m;
  }
}
const _v = new THREE.Vector3(), _c = new THREE.Color();
export const solid = new THREE.MeshLambertMaterial({ vertexColors: true });
export const twoSided = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
// Paper windows and lanterns: brightness follows the hour.
export const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
