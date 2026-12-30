// Sekigahara as you would see it from the messengers' line: thousands of men, three orders to give.
import * as THREE from '../vendor/three.module.min.js';
import { Battle, clock, START } from './battle-core.js';
import { Mesher, INK, solid } from './mesher.js';
import { clamp, damp, fbm, lerp, rng, smooth } from './util.js';
import { $, touch } from './ui.js';
import { sfx } from './audio.js';

const hill = (x, z, a, b, r, h) => h * Math.pow(smooth(r, 0, Math.hypot(x - a, z - b)), 1.3);
const ground = (x, z) => 1.5 + fbm(x * 0.02 + 20, z * 0.02 + 8, 3) * 3 + hill(x, z, -122, -84, 52, 15) + hill(x, z, -110, 6, 48, 9) + hill(x, z, -118, 58, 44, 10) + hill(x, z, -74, 134, 62, 30) + hill(x, z, 186, 104, 88, 36) + hill(x, z, 92, 2, 48, 9)
  + smooth(120, 260, -z) * 70 * (0.5 + fbm(x * 0.018, z * 0.018, 3)) + smooth(170, 300, z) * 60 * (0.5 + fbm(x * 0.018 + 5, z * 0.018, 3)) + smooth(150, 270, -x) * 40 * fbm(x * 0.02, z * 0.02 + 7, 3);

const CARDS = {
  A: ['Fire on Kobayakawa\u2019s hill', 'His letter says he turns when he hears guns. From ten o\u2019clock.'],
  B: ['Send Kikkawa\u2019s letter to Mount Nang\u016b', 'Keeps the M\u014dri out of your rear. Before eleven.'],
  C: ['Call in Wakizaka\u2019s promise', 'He turns on \u014ctani. From ten o\u2019clock.'],
};

export class BattleView {
  constructor(intel, dense, done) {
    this.core = new Battle(intel); this.done = done; this.dense = dense; this.time = 0; this.shown = 0; this.yaw = -1.75; this.pitch = 0.42; this.dist = 190; this.focus = new THREE.Vector3(-20, 4, 8); this.aim = this.focus.clone(); this.touched = -9; this.smoke = [];
    const sc = (this.scene = new THREE.Scene()); sc.fog = new THREE.Fog(0xd9d2b8, 60, 420); sc.background = new THREE.Color(0xd9d2b8);
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.5, 900);
    sc.add(new THREE.HemisphereLight(0xdfe6e4, 0x8a7a55, 1.7)); const s = (this.sun = new THREE.DirectionalLight(0xffe9c4, 1.9)); s.position.set(120, 150, 60); sc.add(s);
    const g = new THREE.PlaneGeometry(640, 560, 128, 112); g.rotateX(-Math.PI / 2); const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color(), k = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = ground(x, z); p.setY(i, y); const n = fbm(x * 0.03, z * 0.03, 3); c.set(0x9a9a55).lerp(k.set(0xc2a65a), smooth(0.4, 0.62, n)).lerp(k.set(0x4f6b48), smooth(9, 22, y)); if (Math.abs(z + 6 + Math.sin(x * 0.03) * 8) < 3) c.set(0xb08d5c); col.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); sc.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })));
    // woods on the hills
    const r = rng(5), tm = new Mesher(6); tm.cyl(0, 0, 0, 0.5, 0.3, 2, 5, 0x5b4031).cyl(0, 1.4, 0, 2.6, 0, 7, 6, 0x3f5f43); const trees = []; for (let i = 0; i < 2600 * dense; i++) { const x = -310 + r() * 620, z = -270 + r() * 540, y = ground(x, z); if (y > 13 && r() < 0.55 && !this.core.units.some((u) => Math.hypot(u.x - x, u.z - z) < 26)) trees.push([x, y, z, 0.7 + r() * 0.7]); }
    const ti = new THREE.InstancedMesh(tm.geometry(), solid, trees.length), M = new THREE.Matrix4(); trees.forEach(([x, y, z, q], i) => ti.setMatrixAt(i, M.makeScale(q, q, q).setPosition(x, y, z))); ti.computeBoundingSphere(); sc.add(ti);
    // men and banners
    const man = new Mesher(8); man.vary = 0.03; man.box(0, 0, 0, 0.7, 1.1, 0.5, 0x3a322e, 0.9).box(0, 1, 0, 0.9, 1.05, 0.6, 0xffffff, 1.05).cyl(0, 2.05, 0, 0.55, 0.05, 0.42, 6, INK.lacquer).box(0.55, 0.6, 0.2, 0.07, 3.7, 0.07, INK.goldPale);
    const flag = new Mesher(9); flag.vary = 0; flag.box(0, 0, 0, 0.16, 7.5, 0.16, INK.timberDark).box(0.75, 3.2, 0, 1.35, 4.2, 0.08, 0xffffff).box(0.75, 5.4, 0, 0.7, 0.7, 0.14, INK.lacquer);
    this.men = []; this.flags = []; const per = 34 / dense;
    for (const u of this.core.units) { const n = Math.ceil(u.full / per), cols = Math.ceil(Math.sqrt(n * 2.4)); for (let i = 0; i < n; i++) this.men.push({ u, i, n, ox: (Math.floor(i / cols) - n / cols / 2) * 1.75 + (r() - 0.5) * 0.7, oz: ((i % cols) - cols / 2) * 1.55 + (r() - 0.5) * 0.7, j: r() * 6.28, fx: 0, fz: 0 }); const f = Math.max(3, Math.round(n / 26)); for (let i = 0; i < f; i++) this.flags.push({ u, ox: (r() - 0.5) * (n / cols) * 1.7, oz: (r() - 0.5) * cols * 1.5, j: r() * 6 }); }
    this.im = new THREE.InstancedMesh(man.geometry(), solid, this.men.length); this.if = new THREE.InstancedMesh(flag.geometry(), solid, this.flags.length); this.im.frustumCulled = this.if.frustumCulled = false; sc.add(this.im, this.if);
    this.tint(); const pm = new Mesher(3); pm.vary = 0.02; pm.blob(0, 0, 0, 1, 0xf3ecd8, 0.8, 0.2); this.puffs = new THREE.InstancedMesh(pm.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.8 }), 90); this.puffs.frustumCulled = false; sc.add(this.puffs);
    this.tags = this.core.units.map((u) => { const d = document.createElement('div'), s2 = document.createElement('span'); s2.textContent = u.name.split(' ')[0] === 'M\u014dri' ? 'M\u014dri' : u.name.split(' ')[0]; d.append(s2); return d; }); $('names').replaceChildren(...this.tags);
    $('battle').hidden = false; $('orders').replaceChildren(...Object.keys(CARDS).map((id) => { const b = document.createElement('button'), s2 = document.createElement('small'); b.append(CARDS[id][0], s2); s2.textContent = intel[id] ? CARDS[id][1] : 'You never learned this secret.'; b.onclick = () => { if (this.core.play(id)) { sfx(id === 'A' ? 'cannon' : 'learn'); this.touched = -9; } }; b.dataset.id = id; return b; }));
  }
  tint() { const c = new THREE.Color(); const of = (u) => c.set(u.side === 'E' ? (u.turned ? 0x5f8fc0 : 0x2f5f97) : u.state === 'hold' && (u.id === 'mori' || u.id === 'kobayakawa' || u.id === 'wakizaka') ? 0xb98a5a : 0xb23a26); this.men.forEach((m, i) => this.im.setColorAt(i, of(m.u))); this.flags.forEach((m, i) => this.if.setColorAt(i, of(m.u))); this.im.instanceColor.needsUpdate = this.if.instanceColor.needsUpdate = true; }
  look(dx, dy) { this.yaw -= dx * 0.004; this.pitch = clamp(this.pitch + dy * 0.003, 0.14, 1.2); this.touched = this.time; }
  zoom(d) { this.dist = clamp(this.dist * (1 + d), 60, 330); this.touched = this.time; }
  update(dt, w, h) {
    const b = this.core; this.time += dt; if (!b.result) { let left = dt * 2.7; while (left > 0) { b.step(Math.min(left, 0.25)); left -= 0.25; } } else if (!this.over) this.over = this.time;
    const fog = smooth(START + 55, START + 14, b.t); this.scene.fog.near = lerp(150, 12, fog); this.scene.fog.far = lerp(620, 150, fog);
    if (b.log.length > this.shown) { const l = b.log[(this.shown = b.log.length) - 1]; $('btext').textContent = l.text; this.tint(); if (l.focus) { const u = b.u(l.focus); this.aim.set(u.x * 0.8, 5, u.z * 0.8); this.aimTill = this.time + 7; } if (/start|turn|A|mori|kwest/.test(l.id)) sfx('alarm'); }
    if (this.time > (this.aimTill || 0)) this.aim.set(-24, 4, 12); this.focus.lerp(this.aim, 1 - Math.exp(-1.6 * dt));
    if (this.time - this.touched > 6) this.yaw += dt * 0.012;
    const fight = b.units.some((u) => u.contact && u.state === 'fight'); if (fight && Math.random() < dt * 1.6) sfx('guns');
    // soldiers follow their unit, jostle when engaged, scatter when it breaks
    const T = this.time, A = this.im.instanceMatrix.array, B = this.if.instanceMatrix.array;
    const put = (arr, i, x, y, z, ry, s) => { const c = Math.cos(ry) * s, q = Math.sin(ry) * s, o = i * 16; arr[o] = c; arr[o + 1] = 0; arr[o + 2] = -q; arr[o + 3] = 0; arr[o + 4] = 0; arr[o + 5] = s; arr[o + 6] = 0; arr[o + 7] = 0; arr[o + 8] = q; arr[o + 9] = 0; arr[o + 10] = c; arr[o + 11] = 0; arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1; };
    for (const u of b.units) { const f = b.u(u.foe); u.dir = u.state === 'rout' ? (u.side === 'W' ? -1.57 : 1.57) : f && u.state === 'fight' ? Math.atan2(f.x - u.x, f.z - u.z) : u.side === 'W' ? 1.57 : -1.57; if (u.id === 'mori' && u.state === 'hold') u.dir = -1.9; u.vd = u.vd === undefined ? u.dir : u.vd + Math.atan2(Math.sin(u.dir - u.vd), Math.cos(u.dir - u.vd)) * Math.min(1, dt * 2); }
    const place = (m, scale) => { const u = m.u, a = u.vd, s = Math.sin(a), c = Math.cos(a), rout = u.state === 'rout'; const act = u.contact && u.state === 'fight'; let f = m.ox, q = m.oz; if (act) { f += Math.sin(T * 2.6 + m.j) * 0.9 + 2.5; q += Math.cos(T * 2 + m.j * 2) * 0.5; } if (rout) { u.rt ??= T; const k = (T - u.rt) * 1.4; f += k * (1 + Math.sin(m.j) * 0.8); q += Math.sin(m.j * 3) * k * 2.2; } return [u.x + s * f + c * q, u.z + c * f - s * q, a]; };
    this.men.forEach((m, i) => { const alive = m.i < m.n * (m.u.men / m.u.full); if (!alive) { put(A, i, 0, -50, 0, 0, 0.001); return; } const [x, z, a] = place(m); const run = m.u.state === 'rout' || (m.u.state === 'fight' && !m.u.contact); put(A, i, x, ground(x, z) + (run ? Math.abs(Math.sin(T * 9 + m.j)) * 0.4 : 0), z, a + Math.sin(m.j) * 0.2, 1.05); });
    this.flags.forEach((m, i) => { const [x, z, a] = place(m); put(B, i, x, ground(x, z), z, a + 1.57 + Math.sin(T * 2 + m.j) * 0.18, m.u.state === 'rout' && T - (m.u.rt || T) > 5 ? 0.001 : 1.25); });
    this.im.instanceMatrix.needsUpdate = this.if.instanceMatrix.needsUpdate = true;
    for (const u of b.units) if (u.contact && u.state === 'fight' && this.smoke.length < 60 && Math.random() < dt * 2.2) this.smoke.push({ x: u.x + Math.sin(u.vd) * 9 + (Math.random() - 0.5) * 12, z: u.z + Math.cos(u.vd) * 9 + (Math.random() - 0.5) * 34, t: 0 });
    this.smoke = this.smoke.filter((s) => (s.t += dt) < 5); const P = this.puffs.instanceMatrix.array; for (let i = 0; i < 90; i++) { const s = this.smoke[i]; if (s) put(P, i, s.x + s.t * 0.8, ground(s.x, s.z) + 2 + s.t * 1.4, s.z, s.t, Math.sin((s.t / 5) * Math.PI) * 2.1); else put(P, i, 0, -60, 0, 0, 0.001); } this.puffs.instanceMatrix.needsUpdate = true;
    const portrait = h > w ? 1.5 : 1; this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    const D = this.dist * portrait, cp = Math.cos(this.pitch); this.camera.position.set(this.focus.x - Math.sin(this.yaw) * cp * D, this.focus.y + Math.sin(this.pitch) * D, this.focus.z - Math.cos(this.yaw) * cp * D); this.camera.position.y = Math.max(this.camera.position.y, ground(this.camera.position.x, this.camera.position.z) + 6); this.camera.lookAt(this.focus);
    const V = new THREE.Vector3(); this.camera.updateMatrixWorld(); b.units.forEach((u, i) => { const t = this.tags[i]; V.set(u.x, ground(u.x, u.z) + 13, u.z).project(this.camera); const off = V.z > 1 || Math.abs(V.x) > 1 || Math.abs(V.y) > 1 || u.state === 'rout' || fog > 0.6; t.style.display = off ? 'none' : ''; if (!off) { t.style.transform = `translate(${((V.x * 0.5 + 0.5) * w) | 0}px,${((0.5 - V.y * 0.5) * h) | 0}px)`; t.style.setProperty('--c', u.side === 'E' ? '#4f8bc9' : u.state === 'hold' ? '#d9a56a' : '#c8402a'); } });
    // readouts
    const E = b.units.filter((u) => u.side === 'E' && u.state !== 'rout').reduce((n, u) => n + u.men, 0), W = b.units.filter((u) => u.side === 'W' && u.state !== 'rout').reduce((n, u) => n + u.men, 0);
    $('bclock').textContent = clock(b.t); $('barE').style.width = `${(E / (E + W)) * 100}%`; $('barW').style.width = `${(W / (E + W)) * 100}%`; $('barText').textContent = `East ${Math.round(E / 100) * 100} men, west ${Math.round(W / 100) * 100}, of whom ${Math.round(b.units.filter((u) => u.side === 'W' && u.state === 'hold').reduce((n, u) => n + u.men, 0) / 100) * 100} have not moved`;
    for (const k of $('orders').children) { k.disabled = !b.can(k.dataset.id); if (b.used['card' + k.dataset.id]) k.lastChild.textContent = 'Done.'; }
    if (this.over && this.time - this.over > 6 && !this.closed) { this.closed = true; $('battle').hidden = true; this.done({ ...b.result, when: `${clock(b.result.t)} in the ${b.result.t < 720 ? 'morning' : 'afternoon'}` }); }
  }
}
export { touch, damp };
