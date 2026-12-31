// A panel that faces the wrong way is not drawn, and the sea shows through the ship. These rays look for one.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { makeShip } from '../js/ships.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
function first(mesh, from, to) { // what a camera would meet first, and whether that side of it is drawn
  const ray = new THREE.Raycaster(from, to.clone().sub(from).normalize()), hit = ray.intersectObject(mesh, false)[0];
  return hit && { y: hit.point.y, x: hit.point.x, d: hit.distance, drawn: hit.face.normal.dot(ray.ray.direction) < 0 };
}
for (const [kind, floor] of [['zeevalk', 1.4], ['sekibune', 0.6], ['nau', 4.7]]) test(`${kind}: planked all round, and decked from end to end`, () => {
  const s = makeShip(kind, false), hull = s.g.children[0]; hull.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  let n = 0; const bad = [];
  for (let z = -0.46; z <= 0.4; z += 0.043) for (const side of [-1, 1]) for (const y of [-0.3, 0.1, 0.45, 0.8]) { const at = V(0, y * floor, z * s.L), h = first(hull, V(side * s.B * 2, y * floor + 1.5, z * s.L), at); n++; if (!h || !h.drawn || Math.abs(h.x) < 0.2) bad.push(['side', side, y, +z.toFixed(2), h]); }
  for (const x of [-0.5, 0, 0.5]) for (const y of [0.3, 0.8]) for (const e of [-1, 1]) { const h = first(hull, V(x, y * floor, e * s.L), V(x * 0.5, y * floor, 0)); n++; if (!h || !h.drawn) bad.push([e > 0 ? 'bow' : 'stern', x, y, h]); }
  for (let z = -0.45; z <= 0.38; z += 0.03) for (const x of [-0.55, -0.3, -0.05, 0.2, 0.45]) { const w = x * s.B * (kind === 'nau' ? 0.62 : 0.8) * (z > 0.2 ? 0.6 : z < -0.33 ? 0.75 : 1), h = first(hull, V(w, 60, z * s.L), V(w, -9, z * s.L)); n++; if (!h || !h.drawn || h.y < floor) bad.push(['deck', x, +z.toFixed(2), h]); }
  assert.deepEqual(bad.slice(0, 6), [], `${bad.length} of ${n} looks went through the hull`);
});
