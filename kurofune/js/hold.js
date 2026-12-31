// Weapons, and the two arms that hold them. The body's part of a blow is recorded (moves.js); the weapon's path is laid out here by hand,
// and the arms are bent until both hands close on it.
import * as THREE from '../vendor/three.module.min.js';
import { clamp, damp, lerp, smooth } from './util.js';
import { ARM, CHEST, FORE, HAND, ROOT, SPINE } from './walk.js';
import { MAT, Mesher, tint } from './mesher.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), CLAV = 5, X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);

// ---------------------------------------------------------------- the things themselves. They point along +z; a blade cuts along -y.
const steel = tint(MAT.iron, 0xcdd5da), dark = tint(MAT.iron, 0x3b3a3c), wrap = tint(MAT.cloth, 0x25303c), ray = tint(MAT.plaster, 0xd8d0bc);
const curve = (z) => 0.055 * Math.pow(clamp((z - 0.1) / 0.75), 2); // a sword bends back towards its spine
function blade(m, z0, z1, wide = 0.0155) {
  const n = 9, P = Array.from({ length: n + 1 }, (_, i) => { const u = i / n, z = lerp(z0, z1, u), w = wide * (u > 0.93 ? lerp(1, 0.1, (u - 0.93) / 0.07) : lerp(1, 0.78, u)), y = curve(z); return [V(0, y + w, z), V(0.0036, y + w * 0.35, z), V(0, y - w, z), V(-0.0036, y + w * 0.35, z)]; });
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) m.quad(P[i][k], P[i][(k + 1) % 4], P[i + 1][(k + 1) % 4], P[i + 1][k], steel);
}
const MAKE = {
  staff: () => { const m = new Mesher(11); m.vary = 0.02; m.tube([V(0, 0, -0.62), V(0.004, 0.003, 0), V(-0.003, 0, 0.6), V(0, 0, 1.13)], [0.0165, 0.017, 0.0165, 0.015], 8, tint(MAT.beam, 0x7a5636)); for (const z of [-0.6, 1.08]) m.tube([V(0, 0, z - 0.025), V(0, 0, z + 0.025)], 0.0185, 8, dark); return [m]; },
  sword: () => {
    const hilt = new Mesher(12), b = new Mesher(13); hilt.vary = b.vary = 0.02; hilt.tube([V(0, -0.004, -0.155), V(0, 0, -0.03), V(0, 0, 0.105)], [0.0145, 0.0135, 0.0145], 8, ray); for (let i = 0; i < 9; i++) for (const s of [1, -1]) hilt.tube([V(-0.0125 * s, 0.012, -0.145 + i * 0.027), V(0.0145 * s, 0, -0.131 + i * 0.027), V(-0.0125 * s, -0.012, -0.118 + i * 0.027)], 0.0042, 4, wrap, false);
    hilt.tube([V(0, -0.004, -0.17), V(0, -0.004, -0.15)], 0.0165, 8, dark).tube([V(0, 0, 0.105), V(0, 0, 0.113)], 0.038, 14, dark).tube([V(0, 0, 0.099), V(0, 0, 0.119)], 0.018, 8, tint(MAT.brass, 0xb08a45)); blade(b, 0.115, 0.85); return [hilt, b];
  },
  pistol: () => {
    const m = new Mesher(14), wood = tint(MAT.beam, 0x5b3a25); m.vary = 0.02; m.tube([V(0, 0.034, 0.02), V(0, 0.036, 0.2), V(0, 0.036, 0.42)], [0.0145, 0.0125, 0.0115], 8, dark, true).tube([V(0, 0.036, 0.405), V(0, 0.036, 0.425)], 0.0135, 8, dark);
    m.tube([V(0, 0.012, 0.36), V(0, 0.012, 0.12), V(0, 0.012, 0.03), V(0, -0.006, -0.03), V(0, -0.045, -0.085), V(0, -0.085, -0.12)], [0.009, 0.0135, 0.018, 0.0195, 0.0165, 0.0165], 8, wood).blob(0, -0.103, -0.132, 0.026, tint(MAT.brass, 0x9c8a63), 1, 0.02, 2); m.rod(V(0, -0.002, 0.03), V(0, -0.002, 0.4), 0.0032, tint(MAT.beam, 0x8a6a48));
    m.at(-0.021, 0.018, 0.03, 0, () => m.box(0, -0.018, 0, 0.005, 0.036, 0.13, steel).tube([V(-0.002, -0.002, 0.01), V(-0.013, -0.002, 0.01)], 0.017, 12, steel).rod(V(-0.008, 0.012, 0.05), V(-0.008, 0.04, 0.025), 0.0045, dark, 5)); m.rod(V(0, -0.02, -0.03), V(0, -0.045, 0), 0.0028, dark, 4).rod(V(0, -0.045, 0), V(0, -0.018, 0.04), 0.0028, dark, 4); return [m];
  },
  scabbard: () => { const m = new Mesher(15); m.vary = 0.01; const P = Array.from({ length: 8 }, (_, i) => { const z = lerp(0.12, 0.9, i / 7); return V(0, curve(z), z); }); m.tube(P, [0.0195, 0.019, 0.0185, 0.018, 0.018, 0.0175, 0.017, 0.016], 8, tint(MAT.lacquer, 0x1d1513)); m.tube([V(0, curve(0.24), 0.23), V(0, curve(0.24), 0.26)], 0.022, 8, tint(MAT.rope, 0x7a2f22)); return [m]; },
};
const made = {};
export function weaponMesh(id) { // hilt first, then what the scabbard hides
  const parts = (made[id] ??= MAKE[id]().map((m) => m.geometry())), g = new THREE.Group(); for (const p of parts) { const m = new THREE.Mesh(p, held); m.castShadow = true; m.receiveShadow = true; m.layers.set(1); g.add(m); } return g;
}
let held; export const useMaterial = (m) => { held = m; };

// ---------------------------------------------------------------- where each hand goes. at: along the shaft; axis: which way a closed hand's little finger to thumb runs
const HANDS = {
  staff: [{ at: V(0, 0, 0.27) }, { at: V(0, 0, -0.2) }], spear: [{ at: V(0, 0, 0.22) }, { at: V(0, 0, -0.36) }], sword: [{ at: V(0, 0, -0.105) }, { at: V(0, 0, 0.055) }],
  pistol: [{ at: V(0, -0.075, 0.02), axis: V(0, 0.86, 0.5).normalize() }, { at: V(0, -0.03, -0.062), axis: V(0, 0.8, 0.6).normalize() }],
};
// Paths: where the middle of the grip is, from the breastbone and turning with the chest (x to his left, y up, z ahead), which way the weapon points, which way it cuts.
const K = (px, py, pz, dx, dy, dz, ex = 0, ey = -1, ez = 0) => { const d = V(dx, dy, dz).normalize(), e = V(ex, ey, ez); e.addScaledVector(d, -e.dot(d)).normalize(); return { p: V(px, py, pz), q: frame(d, e, Q()) }; };
const m4 = new THREE.Matrix4(), t1 = V(), t2 = V(), t3 = V();
function frame(d, e, out) { t1.copy(e).negate(); t2.crossVectors(t1, d).normalize(); t1.crossVectors(d, t2); return out.setFromRotationMatrix(m4.makeBasis(t2, t1, d)); }
const CUTS = {
  right: [[0, K(-0.06, -0.06, 0.34, -0.1, 0.55, 0.8)], [9, K(-0.2, 0.3, 0.12, -0.35, 0.8, -0.5, 0.1, 0.5, 0.85)], [13, K(-0.16, 0.28, 0.3, -0.35, 0.9, 0.25, 0.35, -0.1, 0.95)], [18, K(-0.06, 0.05, 0.46, 0.02, 0.22, 0.97, 0.62, -0.78, 0.1)], [22, K(0.08, -0.12, 0.4, 0.66, -0.2, 0.72, 0.45, -0.85, -0.3)], [28, K(0.1, -0.16, 0.32, 0.84, -0.22, 0.45, 0.3, -0.9, -0.35)]],
  left: [[0, K(0.1, -0.14, 0.32, 0.84, -0.18, 0.48, 0.3, -0.9, -0.35)], [5, K(0.13, 0.13, 0.33, 0.85, 0.42, -0.3, -0.3, 0.2, 0.93)], [10, K(0.11, 0.1, 0.41, 0.62, 0.35, 0.7, -0.85, 0, 0.5)], [14, K(0.03, 0, 0.46, -0.05, 0.16, 0.98, -0.93, -0.36, 0)], [18, K(-0.1, -0.1, 0.4, -0.72, -0.12, 0.68, -0.6, -0.4, -0.7)], [25, K(-0.16, -0.12, 0.3, -0.86, -0.12, 0.42, -0.4, -0.6, -0.7)]],
  over: [[0, K(-0.12, -0.08, 0.3, -0.7, 0.1, 0.6, -0.4, -0.6, -0.7)], [6, K(-0.02, 0.42, 0.14, -0.05, 0.66, -0.75, 0, 0.75, 0.66)], [10, K(-0.01, 0.4, 0.3, 0, 0.98, 0.15, 0, -0.15, 0.98)], [14, K(0, 0.1, 0.47, 0, 0.2, 0.98)], [18, K(0.01, -0.18, 0.42, 0.04, -0.34, 0.94)], [24, K(0.01, -0.2, 0.38, 0.05, -0.3, 0.95)]],
  lunge: [[0, K(-0.12, -0.14, 0.2, 0.08, 0.1, 0.99)], [8, K(-0.17, -0.1, 0.02, 0.1, 0.07, 0.99)], [12, K(-0.1, -0.03, 0.22, 0.03, 0.03, 1)], [17, K(0.02, 0.04, 0.5, -0.04, 0, 1)], [22, K(0.02, 0.03, 0.46, -0.03, 0, 1)], [34, K(-0.1, -0.12, 0.22, 0.08, 0.1, 0.99)], [40, K(-0.12, -0.14, 0.2, 0.08, 0.1, 0.99)]],
};
const HOLD = {
  staff: { ready: K(-0.06, -0.13, 0.28, 0.16, 0.36, 0.92), low: K(-0.32, -0.45, -0.13, 0.04, 0.13, 0.98), guard: K(0.02, 0.08, 0.36, 0.86, 0.5, 0.12) },
  spear: { ready: K(-0.12, -0.14, 0.2, 0.08, 0.1, 0.99), low: K(-0.12, -0.16, 0.18, 0.06, 0.12, 0.99), guard: K(0, 0.08, 0.32, 0.8, 0.58, 0.15) },
  sword: { ready: K(-0.02, -0.12, 0.36, 0.03, 0.5, 0.86), low: K(-0.33, -0.41, 0.12, -0.12, -0.42, 0.9), guard: K(-0.04, 0.12, 0.36, 0.7, 0.62, 0.34, 0.5, -0.2, 0.85) },
  pistol: { ready: K(-0.1, 0.33, 0.6, 0, 0, 1), low: K(-0.13, -0.08, 0.34, 0.12, 0.42, 0.9), guard: K(-0.1, 0.33, 0.6, 0, 0, 1), load: K(0, -0.12, 0.3, 0.1, 0.93, 0.35, 0, -0.35, 0.93) },
};
const CLOSE = K(-0.08, -0.06, 0.26, 0.42, 0.78, 0.46);
// Put away: [bone, where from that joint, which way the point goes]
const AWAY = {
  staff: [CHEST, K(-0.05, 0.02, -0.2, 0.42, 0.9, -0.04, 0, 0, -1)], sword: [ROOT, K(0.2, 0.09, 0.2, 0.06, -0.42, -0.9, 0, 0.9, -0.42)], pistol: [ROOT, K(-0.09, 0.12, 0.165, 0.42, -0.9, 0.08, 0, 0, -1)],
};
// On the way out: a staff comes over the right shoulder, a sword is pulled clear of its scabbard before it swings round.
const VIA = { staff: K(-0.3, 0.12, 0.1, 0.12, 0.96, 0.24, 0, -0.24, 0.96), sword: K(0.06, -0.08, 0.42, 0.88, 0.16, 0.42, -0.42, 0, 0.9) }, PULL = 0.4;
export const POINT = { staff: 1.13, spear: 1.48, sword: 0.85, pistol: 0.42 }; // from the grip to the point

// ---------------------------------------------------------------- the arms
const cp = V(), cq = Q(), yq = Q(), g = { p: V(), q: Q() }, chain = [0, 1].map(() => ({ s: V(), q: Q() })), S = V(), G = V(), A = V(), D = V(), F = V(), U = V(), W = V(), N = V(), T = V(), h = V(), hp = V(), n0 = V(), Rh = Q(), Ru = Q(), Rf = Q(), q1 = Q(), q2 = Q(), q3 = Q(), qI = Q(), B0 = new THREE.Matrix4(), B1 = new THREE.Matrix4(), wp = V(), wq = Q();
const basis = (m, a, b) => { t1.copy(a).normalize(); t2.copy(b).addScaledVector(t1, -b.dot(t1)).normalize(); t3.crossVectors(t1, t2); return m.makeBasis(t1, t2, t3); };
const between = (a, b, c, d, out) => { basis(B0, a, b); basis(B1, c, d); return out.setFromRotationMatrix(B1.multiply(B0.transpose())); }; // the turn that takes the pair a, b to the pair c, d
const twist = (q, axis, out) => { const d = q.x * axis.x + q.y * axis.y + q.z * axis.z; out.set(axis.x * d, axis.y * d, axis.z * d, q.w); return out.lengthSq() < 1e-9 ? out.identity() : out.normalize(); };

function joints(b, i, p, q) { // where bone i is, from the feet up, before the arms are touched
  const L = []; for (let x = b[i]; x && x.isBone; x = x.parent) L.unshift(x); p.set(0, 0, 0); q.identity(); for (const x of L) { p.add(T.copy(x.position).applyQuaternion(q)); q.multiply(x.quaternion); } return p;
}
// Bends arm i of figure k so that its closed hand holds the shaft at `at`; returns how far short it fell.
function reach(k, b, i, at, axis, weight) {
  const c = chain[i], L = k.arms[i], grip = L.grip, a = L.a, l = L.b; S.copy(c.s); F.subVectors(at, S).normalize(); let short = 0;
  for (let n = 0; n < 3; n++) {
    hp.copy(F).addScaledVector(axis, -F.dot(axis)); if (hp.lengthSq() < 0.02) hp.set(0, -1, 0).addScaledVector(axis, axis.y); hp.normalize(); between(grip.a, grip.c, axis, hp, Rh);
    h.copy(grip.c).applyQuaternion(Rh); const len = h.length(), off = Math.acos(clamp(h.dot(F) / len, -1, 1)), ease = clamp(off - 0.3, 0, 0.5); if (ease > 0) { T.crossVectors(h, F).normalize(); Rh.premultiply(q1.setFromAxisAngle(T, ease)); h.copy(grip.c).applyQuaternion(Rh); } // the shaft may lie a little across the palm
    W.subVectors(at, h); D.subVectors(W, S); const full = a + l, d0 = D.length(), d = clamp(d0, full * 0.32, full * 0.985); short = Math.max(0, d0 - full * 0.985); D.normalize();
    T.copy(X).applyQuaternion(yq); const over = clamp((i ? 1 : -1) * D.dot(T) * 1.5); N.set((i ? -1 : 1) * (0.62 + over * 0.6), -0.66 + over * 0.15, -0.42 + D.y * 0.5 + over * 0.75).applyQuaternion(yq); // an arm that crosses the chest goes round it
    N.addScaledVector(D, -N.dot(D)).normalize(); const ca = clamp((a * a + d * d - l * l) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca); U.copy(D).multiplyScalar(ca).addScaledVector(N, sa); // elbows go down and out
    F.copy(D).multiplyScalar(d).addScaledVector(U, -a).normalize();
  }
  if (!weight) return short;
  n0.crossVectors(L.u, L.f); T.crossVectors(N, D); between(L.u, n0, U, T, Ru); between(L.f, n0, F, T, Rf);
  q1.copy(Rf).invert().multiply(Rh); twist(q1, L.f, q2); q3.identity().slerp(q2, 0.55); Rf.multiply(q3); // the forearm takes its share of the wrist's turn
  const w = (x, q) => { if (weight >= 1) x.quaternion.copy(q); else x.quaternion.slerp(q, weight); };
  w(b[ARM + i], q1.copy(c.q).invert().multiply(Ru)); w(b[FORE + i], q1.copy(Ru).invert().multiply(Rf)); w(b[HAND + i], q1.copy(Rf).invert().multiply(Rh)); return short;
}
export function armLengths(J, grip) { // measured once for each kind of figure
  const v = (a, b) => V(J[a][0] - J[b][0], J[a][1] - J[b][1], J[a][2] - J[b][2]);
  return [0, 1].map((i) => { const u = v(FORE + i, ARM + i), f = v(HAND + i, FORE + i), c = grip[i]; return { a: u.length(), b: f.length(), u: u.normalize(), f: f.normalize(), grip: { c: V(c[0] - J[HAND + i][0], c[1] - J[HAND + i][1], c[2] - J[HAND + i][2]), a: V(c[3], c[4], c[5]).normalize() } }; });
}

const cut = { p: V(), q: Q() }, mix = (o, a, b, t) => { o.p.lerpVectors(a.p, b.p, t); o.q.slerpQuaternions(a.q, b.q, t); return o; };
function along(keys, f) { let i = 0; while (i < keys.length - 2 && f > keys[i + 1][0]) i++; const [f0, a] = keys[i], [f1, b] = keys[i + 1]; let t = clamp((f - f0) / (f1 - f0)); return mix(cut, a, b, i === 0 ? smooth(0, 1, t) : t); }

// Called after the body has been posed. who.hold = { id, k: how far drawn, low, guard, load, act }, who.tool: the thing in the hand, or a guard's spear on its own bone.
export function carry(who) {
  const o = who.hold, k = who.k, b = who.bones, id = o.id, spear = id === 'spear', H = HOLD[id], away = who.away?.[id] || AWAY[id]; if (!k.arms) return;
  joints(b, CHEST, cp, cq); yq.copy(cq); yq.slerp(qI.identity(), 0.4);
  mix(g, H.ready, H.low, o.low || 0); if (spear && o.close) mix(g, g, CLOSE, o.close); // too near for the point: he brings the shaft up
  if (o.guard) mix(g, g, H.guard, o.guard); if (o.load) { mix(g, g, H.load || H.low, o.load); } if (o.act?.k && CUTS[o.act.clip]) { const c = along(CUTS[o.act.clip], o.act.f); if (spear || id === 'staff') c.p.z -= 0.04 + (spear ? (o.close || 0) * 0.42 : 0); mix(g, g, c, smooth(0, 1, o.act.k)); }
  if (o.kick) { g.p.z -= o.kick * 0.09; g.q.multiply(q1.setFromAxisAngle(X, -o.kick * 0.55)); } // a pistol jumps
  wp.copy(g.p).applyQuaternion(yq).add(cp); wq.copy(g.q); if (o.aim) wq.premultiply(q1.setFromAxisAngle(X, -o.aim * (1 - (o.low || 0))));
  for (let i = 0; i < 2; i++) { joints(b, CLAV + i, chain[i].s, chain[i].q); chain[i].s.add(T.copy(b[ARM + i].position).applyQuaternion(chain[i].q)); }
  const loose = id === 'staff' || id === 'sword' ? smooth(0, 1, o.low || 0) * (1 - (o.guard || 0)) * (1 - smooth(0, 1, o.act?.k || 0)) : 0; // at ease he carries it in one hand
  if (id === 'staff') { SLIDE.at.set(0, 0, lerp(-0.2, 0.2, loose)); o.rest = damp(o.rest || 0, loose > 0.95 && who.speed < 0.1 && !who.crouch ? 1 : 0, 6, 1 / 60); if (o.rest > 0.01) { const e = smooth(0, 1, o.rest); wp.lerp(G.set(-0.36, 0.635, 0.2), e); wq.slerp(STAND, e); SLIDE.at.z += 0.26 * e; } }
  const hands = id === 'staff' ? [HANDS.staff[0], SLIDE] : HANDS[id], out = smooth(0, 1, o.k), ik = smooth(0, 0.2, o.k), one = id === 'pistol' ? o.load || 0 : 1 - loose;
  let restP, restQ; if (spear) { joints(b, HAND + 1, G, q2); const p = who.b.prop; restP = p.position.clone().applyQuaternion(q2).add(G); restQ = q2.clone().multiply(q1.setFromAxisAngle(X, -Math.PI / 2)); } else { const [bone, r] = away; joints(b, bone, G, q2); restP = r.p.clone().applyQuaternion(q2).add(G); restQ = q2.clone().multiply(r.q); }
  if (out < 1) {
    const via = VIA[id]; if (via) {
      const u = o.k, half = 0.6; T.copy(via.p).applyQuaternion(yq).add(cp); if (id === 'sword') { G.set(0, 0, -PULL * smooth(0, 0.4, u)).applyQuaternion(restQ); restP.add(G); const t = smooth(0.32, half, u); restP.lerp(T, t); restQ.slerp(via.q, t); } else { const t = smooth(0, half, u); restP.lerp(T, t); restQ.slerp(via.q, t); }
      const e = smooth(half - 0.08, 1, u); wp.lerpVectors(restP, wp, e); wq.slerpQuaternions(restQ, wq, e);
    } else { wp.lerpVectors(restP, wp, out); if (!spear) wp.z += Math.sin(out * Math.PI) * 0.12; wq.slerpQuaternions(restQ, wq, out); }
  }
  if (ik > 0) {
    for (let n = 0; n < 2; n++) for (let i = 0; i < 2; i++) { if (!i && !one) continue; const m = hands[i]; const s = reach(k, b, i, G.copy(m.at).applyQuaternion(wq).add(wp), A.copy(m.axis || Z).applyQuaternion(wq), 0); if (s) wp.addScaledVector(D, -s * out); } // too far for his arms: bring it in
    for (let i = 0; i < 2; i++) { const m = hands[i]; T.copy(m.at); if (!i && id === 'pistol') T.set(0, 0.02, 0.4 + Math.sin(who.t * 7) * 0.05); const w = i ? ik : (id === 'staff' || spear ? smooth(0.2, 0.75, o.k) : id === 'pistol' ? ik : smooth(0.45, 0.95, o.k)) * one; if (w > 0) reach(k, b, i, G.copy(T).applyQuaternion(wq).add(wp), A.copy(m.axis || Z).applyQuaternion(wq), w); }
  }
  if (spear) { const p = who.b.prop; joints(b, HAND + 1, G, q2); q2.invert(); p.position.copy(wp).sub(G).applyQuaternion(q2); p.quaternion.copy(q2).multiply(wq).multiply(q1.setFromAxisAngle(X, Math.PI / 2)); } else if (who.tool) { who.tool.position.copy(wp); who.tool.quaternion.copy(wq); if (who.tool.children[1]) who.tool.children[1].visible = o.k > 0.02; }
}
const SLIDE = { at: V() }, STAND = frame(V(0.03, 1, 0.05).normalize(), V(0, -0.05, 1), Q());
// Weapons that are put away ride on the body.
const rp = V(), rq = Q(), FLAT = Q().setFromAxisAngle(Y, 0.16); // a man who sits lays his staff beside him
export function stow(who, id, mesh) { const [bone, r] = who.away?.[id] || AWAY[id]; joints(who.bones, bone, rp, rq); mesh.position.copy(r.p).applyQuaternion(rq).add(rp); mesh.quaternion.copy(rq).multiply(r.q); if (id === 'staff' && who.seated > 0) { mesh.position.lerp(T.set(-0.62, 0.03, 0.15), who.seated); mesh.quaternion.slerp(FLAT, who.seated); } if (id === 'sword' && mesh.children[1]) mesh.children[1].visible = false; }
export function letGo(who, k, tool) { // what a falling man was holding comes to rest beside him
  const b = who.bones, p = who.b.prop; if (tool) { if (!who.fell) who.fell = { p: tool.position.clone(), q: tool.quaternion.clone() }; D.set(-0.7, 0.03, 0.5); q3.setFromAxisAngle(Y, 0.5).multiply(q1.setFromAxisAngle(Z, 1.5)); tool.position.lerpVectors(who.fell.p, D, k); tool.position.y = lerp(who.fell.p.y, D.y, k * k); tool.position.x -= Math.sin(k * Math.PI) * 0.3; tool.quaternion.slerpQuaternions(who.fell.q, q3, k); return; }
  joints(b, HAND + 1, G, q2); restA.copy(p.position).applyQuaternion(q2).add(G); restB.copy(q2).multiply(p.quaternion); D.set(-0.66, 0.035, 0.1); between(Y, X, T.set(0.25, 0.01, 1).normalize(), U.set(1, 0, -0.25), q3); restA.lerp(D, k); restB.slerp(q3, k); q2.invert(); p.position.copy(restA).sub(G).applyQuaternion(q2); p.quaternion.copy(q2).multiply(restB);
}
const restA = V(), restB = Q();
export function sheathOf(scab, J) { // where a figure's own scabbard keeps its sword: mouth, and the way out
  const d = V(scab[3], scab[4], scab[5]), m = V(scab[0] - J[ROOT][0], scab[1] - J[ROOT][1], scab[2] - J[ROOT][2]).addScaledVector(d, 0.115); return [ROOT, { p: m, q: frame(d.clone().negate(), V(0, 1, 0).addScaledVector(d, -d.y).normalize(), Q()) }];
}
export { CUTS, HOLD, SPINE };
