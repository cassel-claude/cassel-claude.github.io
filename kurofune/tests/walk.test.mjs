// People walk without skating, sinking or snapping their joints. Run: node --test kurofune/tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { BALL, FOOT, Gait, choose, limbs, sample, stride } from '../js/walk.js';

// a grown man's joints, close to the pilot's: left side first, in metres
const J = [[0, .96, 0], [0, 1.08, 0], [0, 1.25, 0], [0, 1.5, 0], [0, 1.58, 0], [.03, 1.45, 0], [-.03, 1.45, 0], [.18, 1.45, 0], [-.18, 1.45, 0], [.26, 1.18, 0], [-.26, 1.18, 0], [.29, .94, .08], [-.29, .94, .08], [.1, .94, 0], [-.1, .94, 0], [.145, .51, .035], [-.145, .51, .035], [.18, .07, .02], [-.18, .07, .02], [-.29, .94, .08], [.18, .012, .13], [-.18, .012, .13]];
const PARENT = [-1, 0, 1, 2, 3, 2, 2, 5, 6, 7, 8, 9, 10, 0, 0, 13, 14, 15, 16, 12, 17, 18];
function person() {
  const group = new THREE.Group(), bones = J.map((j, i) => { const b = new THREE.Bone(), p = J[PARENT[i]] || [0, 0, 0]; b.position.set(j[0] - p[0], j[1] - p[1], j[2] - p[2]); return b; }); bones.forEach((b, i) => (PARENT[i] < 0 ? group : bones[PARENT[i]]).add(b));
  const limb = limbs(J); return { x: 0, y: 0, z: 0, ry: 0.4, crouch: 0, swim: 0, down: 0, bones, group, gait: new Gait({ J, limb, thigh: limb[0].a, calf: limb[0].b }) };
}
function walk(v, { seconds = 5, ground = () => 0, crouch = 0, reach = 1, turn = 0 } = {}) { // returns what the soles and knees did, frame by frame
  const p = person(), dt = 1 / 60, log = []; p.crouch = crouch; let last = null;
  for (let i = 0; i < seconds * 60; i++) {
    p.ry += turn * dt; p.x += Math.sin(p.ry) * v * dt; p.z += Math.cos(p.ry) * v * dt; p.y = ground(p.x, p.z); p.gait.move(p, v, dt, { reach, ground, fine: true }); p.group.position.set(p.x, p.y, p.z); p.group.rotation.y = p.ry; p.group.updateMatrixWorld(true);
    const at = (f, z) => new THREE.Vector3(0, -J[FOOT][1], z).applyMatrix4(p.bones[FOOT + f].matrixWorld), feet = [0, 1].map((f) => { const b = at(f, BALL), h = at(f, -0.05); return { b, low: Math.min(b.y - ground(b.x, b.z), h.y - ground(h.x, h.z)) }; }), q = p.bones.map((b) => b.quaternion.clone());
    if (i > 60) log.push({ still: Math.min(...feet.map((f, k) => Math.hypot(f.b.x - last.feet[k].b.x, f.b.z - last.feet[k].b.z) / dt)), low: Math.min(feet[0].low, feet[1].low), spin: Math.max(...q.map((r, k) => r.angleTo(last.q[k]) / dt)) }); last = { feet, q };
  }
  return { slide: log.reduce((s, r) => s + r.still, 0) / log.length / v, low: Math.min(...log.map((r) => r.low)), high: Math.max(...log.map((r) => r.low)), spin: Math.max(...log.map((r) => r.spin)) };
}

test('recordings loop, and blend in order of speed', () => {
  for (let c = 0; c < 7; c++) { let last = null; for (let k = 0; k <= 128; k++) { const P = sample([c, c, 0], k / 128).map((q) => q.clone()); if (last) P.forEach((q, i) => assert.ok(q.angleTo(last[i]) < 0.12, `gait ${c}, bone ${i} jumps at ${k}`)); last = P; } }
  let was = 0; for (let u = 0.3; u < 8; u += 0.05) { const s = stride(choose(u), u); assert.ok(s >= was - 1e-6 && s < 4); was = s; }
});
test('one foot stays put at any walking pace, straight or turning', () => {
  for (const [v, o] of [[0.8, {}], [1.45, {}], [1.75, { crouch: 1 }], [1.3, { reach: 0.64 }], [1.45, { turn: 1 }]]) { const r = walk(v, o); assert.ok(r.slide < 0.08, `${v} m/s ${JSON.stringify(o)}: the standing foot moves at ${(r.slide * 100).toFixed(1)}% of walking speed`); assert.ok(r.high < 0.05, `off the ground by ${r.high.toFixed(3)} m`); }
});
test('soles stay on top of the ground, flat or sloping', () => {
  for (const v of [1.4, 3.2, 6.3]) { const r = walk(v); assert.ok(r.low > -0.015, `${v} m/s: ${r.low.toFixed(3)} m under`); } const hill = walk(1.4, { ground: (x) => x * 0.3 }); assert.ok(hill.low > -0.07, `hill: ${hill.low.toFixed(3)} m under`);
});
test('no joint moves faster than a runner\'s', () => { for (const v of [1.4, 3.2, 6.3]) { const r = walk(v); assert.ok(r.spin < 26, `${v} m/s: ${(r.spin * 57.3).toFixed(0)} degrees a second`); } });
