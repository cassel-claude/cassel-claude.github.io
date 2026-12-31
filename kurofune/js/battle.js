// Sekigahara as you would see it from the messengers' line: thousands of men, three orders to give.
import * as THREE from '../vendor/three.module.min.js';
import { Battle, clock, START } from './battle-core.js';
import { Mesher, MAT, solid, tint } from './mesher.js';
import { env, makeSky } from './sky.js';
import { bumpGLSL, noiseGLSL, surface, TEX } from './gfx.js';
import { stand } from './land.js';
import { Puffs } from './fx.js';
import { clamp, damp, fbm, lerp, rng, smooth } from './util.js';
import { $, touch } from './ui.js';
import { sfx } from './audio.js';
import { speak } from './voice.js';

const hill = (x, z, a, b, r, h) => h * Math.pow(smooth(r, 0, Math.hypot(x - a, z - b)), 1.3);
const ground = (x, z) => 1.5 + fbm(x * 0.02 + 20, z * 0.02 + 8, 3) * 3 + hill(x, z, -122, -84, 52, 15) + hill(x, z, -110, 6, 48, 9) + hill(x, z, -118, 58, 44, 10) + hill(x, z, -74, 134, 62, 30) + hill(x, z, 186, 104, 88, 36) + hill(x, z, 92, 2, 48, 9)
  + smooth(120, 260, -z) * 70 * (0.5 + fbm(x * 0.018, z * 0.018, 3)) + smooth(170, 300, z) * 60 * (0.5 + fbm(x * 0.018 + 5, z * 0.018, 3)) + smooth(150, 270, -x) * 40 * fbm(x * 0.02, z * 0.02 + 7, 3);

// The valley floor in October: cut paddies divided by banks, dry grass on the slopes, a trodden highway.
function field() {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { gC: { value: TEX.groundC }, gN: { value: TEX.groundN } }); s.vertexShader = 'varying vec3 wq;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nwq=position;');
    s.fragmentShader = `uniform highp sampler2DArray gC,gN;varying vec3 wq;${noiseGLSL}${bumpGLSL}\n` + s.fragmentShader.replace('#include <color_fragment>', `vec2 p=wq.xz;float up=wq.y;vec2 sk=vec2(p.x*.96+p.y*.27+sin(p.y*.04)*3.,p.y*.96-p.x*.27+sin(p.x*.05)*3.);sk+=(vec2(ns(p*.03),ns(p*.03+9.))-.5)*9.;float rw=floor(sk.y/12.),wd=14.+16.*hs(vec2(rw,5.));vec2 cl=vec2(sk.x/wd+hs(vec2(rw,1.)),sk.y/12.);vec2 id=floor(cl),f=fract(cl);float bank=min(min(f.x,1.-f.x)*wd,min(f.y,1.-f.y)*12.)+(ns(p*1.3)-.5)*.5;float h=hs(id+3.);
      float flat_=smoothstep(9.,5.,up)*smoothstep(.34,.46,fb(p*.012+4.));float n=fb(p*.05);vec3 a=texture(gC,vec3(p*.21,0.)).rgb,b=texture(gC,vec3(p*.17,1.)).rgb,c=texture(gC,vec3(p*.15,4.)).rgb,a2=texture(gC,vec3(p*.031,0.)).rgb;
      vec3 k=a*mix(.55,1.5,a2.g*2.)*mix(vec3(1.02,1.,.72),vec3(1.7,1.35,.62),smoothstep(.3,.7,n));vec3 crop=mix(c*vec3(.8,.76,.6),mix(vec3(.34,.27,.115),vec3(.24,.225,.10),fract(h*7.)),step(.16,h));crop*=.72+.36*smoothstep(.2,.8,abs(fract((h>.5?sk.x:sk.y)*1.1)-.5)*2.)+.2*ns(p*2.);
      k=mix(k,crop,flat_*smoothstep(.3,.75,bank));k=mix(k,b*mix(vec3(.72,.70,.52),vec3(.95,.84,.6),n),smoothstep(9.,15.,up)*.7);float road=abs(p.y+6.+sin(p.x*.03)*8.)+(ns(p*.5)-.5)*1.6;k=mix(k,c*1.25,smoothstep(3.2,2.,road));diffuseColor.rgb=k;`)
      .replace('#include <normal_fragment_maps>', 'vec3 nm=texture(gN,vec3(wq.xz*.21,0.)).rgb;normal=bump(normal,-vViewPosition,wq.xz,(nm.xy*2.-1.)*.8);'); };
  return m;
}

const CARDS = {
  A: ['Fire on Kobayakawa\u2019s hill', 'His letter says he turns when he hears guns. From ten o\u2019clock.'],
  B: ['Send Kikkawa\u2019s letter to Mount Nang\u016b', 'Keeps the M\u014dri out of your rear. Before eleven.'],
  C: ['Call in Wakizaka\u2019s promise', 'He turns on \u014ctani. From ten o\u2019clock.'],
};

export class BattleView {
  constructor(intel, dense, done, sky) {
    this.core = new Battle(intel); this.done = done; this.dense = dense; this.sky = sky; this.time = 0; this.shown = 0; this.yaw = -1.75; this.pitch = 0.3; this.dist = 150; this.focus = new THREE.Vector3(-20, 4, 8); this.aim = this.focus.clone(); this.touched = -9; this.smoke = [];
    const sc = (this.scene = new THREE.Scene()); this.camera = new THREE.PerspectiveCamera(46, 1, 0.5, 2600); this.camera.layers.enable(1);
    const s = (this.sun = new THREE.DirectionalLight(0xffffff, 3)); s.castShadow = true; s.shadow.mapSize.setScalar(touch ? 1024 : 4096); const c0 = s.shadow.camera; c0.left = c0.bottom = -170; c0.right = c0.top = 170; c0.near = 1; c0.far = 700; s.shadow.bias = -0.0006; s.shadow.normalBias = 0.25; sc.add(s, s.target); this.dome = makeSky(); sc.add(this.dome);
    const n0 = touch ? 120 : 200, g = new THREE.PlaneGeometry(900, 800, n0, n0); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i))); g.computeVertexNormals(); const land = new THREE.Mesh(g, field()); land.receiveShadow = true; sc.add(land);
    const r = rng(5), U = this.core.units, spots = []; for (let i = 0; i < 9000 * dense; i++) { const x = -430 + r() * 860, z = -390 + r() * 780, y = ground(x, z), e = fbm(x * 0.03 + 9, z * 0.03, 2); if ((y > 11 ? r() < 0.85 : e > 0.66 && r() < 0.3) && !U.some((u) => Math.hypot(u.x - x, u.z - z) < (u.men > 14000 ? 34 : 24)) && Math.abs(z + 6 + Math.sin(x * 0.03) * 8) > 9) { const t = r(); spots.push({ x, y: y - 0.2, z, a: r() * 6.28, s: 0.7 + r() * 0.6, v: 0.8 + r() * 0.35, h: (r() - 0.5) * 0.16, kind: t < 0.5 ? 'cedar' : t < 0.68 ? 'pine' : t < 0.9 ? 'oak' : 'maple' }); } } stand(sc, spots);
    // camps: white curtains round each lord's stool, stakes in front of the western line
    const m = new Mesher(12), white = tint(MAT.cloth, 0xe9e2d0), V = (x, y, z) => new THREE.Vector3(x, y, z);
    for (const u of U) { const W = u.side === 'W' ? -1 : 1, cx = u.x + W * (u.men > 14000 ? 30 : 17), cz = u.z, crest = tint(MAT.cloth, u.side === 'E' ? 0x22436b : 0x7f2d20), w = u.men > 14000 ? 9 : 6; for (let i = 0; i < 11; i++) { const q = (k) => { const t = (k / 11) * 4; return t < 1 ? [W * w, -w + t * 2 * w] : t < 2 ? [W * (w - (t - 1) * 2 * w), w] : t < 3 ? null : [W * (-w + (t - 3) * 2 * w), -w]; }, A = q(i), B = q(i + 1); if (!A || !B) continue; const ya = ground(cx + A[0], cz + A[1]), yb = ground(cx + B[0], cz + B[1]), P = (d, y) => V(cx + d[0], y, cz + d[1]); m.rod(P(A, ya), P(A, ya + 2.7), 0.07, MAT.beamDark, 4); for (const f of [0, 1]) for (const [l, h, k] of [[0.25, 1.5, white], [1.5, 1.85, crest], [1.85, 2.4, white]]) { const e = [P(A, ya + l), P(B, yb + l), P(B, yb + h), P(A, ya + h)]; m.quad(...(f ? e.reverse() : e), k); } }
      if (['ishida', 'konishi', 'ukita', 'otani'].includes(u.id)) for (const f of [-1, 1]) for (let i = 0; i < 16; i++) { const x = u.x + 13 + Math.sin(i) * 0.4, z = u.z + f * (3 + i * 0.85), y = ground(x, z); m.rod(V(x, y - 0.2, z), V(x + 0.5, y + 2, z), 0.07, MAT.beamGrey, 4); if (i < 15) for (const h of [0.7, 1.4]) m.rod(V(x + 0.2, y + h, z), V(x + 0.2, ground(x, z + f * 0.85) + h, z + f * 0.85), 0.045, MAT.bamboo, 4); } }
    const camps = m.mesh(solid); sc.add(camps);
    // men: a foot soldier in few enough faces to field thousands. White parts take the army's colour.
    const man = new Mesher(8), W = 0xffffff, dark = tint(MAT.lacquer, 0x2a2523), skin = 0xd9a680; man.vary = 0.03;
    for (const f of [-1, 1]) man.tube([V(f * 0.13, 0.95, 0), V(f * 0.15, 0.5, 0.05), V(f * 0.15, 0.04, 0)], [0.13, 0.1, 0.065], 5, tint(MAT.cloth, 0x3b3631)).tube([V(f * 0.27, 1.5, 0), V(f * 0.36, 1.2, 0.06), V(f * 0.24, 1.08, 0.3)], [0.09, 0.075, 0.05], 4, tint(MAT.cloth, 0x8c8478));
    man.tube([V(0, 0.72, 0), V(0, 0.98, 0), V(0, 1.02, 0), V(0, 1.5, 0), V(0, 1.62, 0)], [0.3, 0.21, 0.23, 0.26, 0.1], 7, W).tube([V(0, 1.14, 0), V(0, 1.2, 0)], 0.255, 7, dark, false).tube([V(0, 1.3, 0), V(0, 1.36, 0)], 0.265, 7, dark, false).cyl(0, 1.6, 0.02, 0.085, 0.1, 0.22, 6, skin).tube([V(0, 1.78, 0), V(0, 1.94, 0), V(0, 1.98, 0)], [0.33, 0.12, 0.02], 8, dark);
    const spear = new Mesher(8), back = new Mesher(8); spear.rod(V(0.3, 0.1, 0.34), V(0.3, 4.4, 0.34), 0.022, MAT.beamDark, 3).tube([V(0.3, 4.4, 0.34), V(0.3, 4.55, 0.34), V(0.3, 4.75, 0.34)], [0.02, 0.04, 0.002], 4, tint(MAT.iron, 0xb9bdc0)); back.rod(V(0, 1.2, -0.27), V(0, 3.2, -0.27), 0.018, MAT.bamboo, 3); for (const f of [0, 1]) { const q = [V(0, 2.1, -0.27), V(0.42, 2.1, -0.27), V(0.42, 3.15, -0.27), V(0, 3.15, -0.27)]; back.quad(...(f ? q.reverse() : q), W); }
    for (const k of [spear, back]) { const o = man.p.length / 3; man.p.push(...k.p); man.c.push(...k.c); man.t.push(...k.t); man.l.push(...k.l); man.g.push(...k.g.map((v) => (v ? v + 60 + o : 0))); }
    const flag = new Mesher(9); flag.vary = 0; flag.rod(V(0, 0, 0), V(0, 7.6, 0), 0.06, MAT.beamDark, 5).rod(V(0, 7.45, 0), V(1.1, 7.45, 0), 0.03, MAT.beamDark, 4); for (const f of [0, 1]) for (let i = 0; i < 6; i++) { const y0 = 3.1 + i * 0.72, y1 = y0 + 0.72, q = [V(0.05, y0, 0), V(1.08, y0, 0), V(1.08, y1, 0), V(0.05, y1, 0)]; flag.quad(...(f ? q.reverse() : q), tint(MAT.cloth, i === 4 ? 0x1c1917 : i === 5 || i === 3 ? 0xe9e2d0 : 0xffffff)); }
    this.men = []; this.flags = []; const per = 34 / dense;
    for (const u of U) { const n = Math.ceil(u.full / per), cols = Math.ceil(Math.sqrt(n * 2.4)); for (let i = 0; i < n; i++) this.men.push({ u, i, n, ox: (Math.floor(i / cols) - n / cols / 2) * 1.75 + (r() - 0.5) * 0.7, oz: ((i % cols) - cols / 2) * 1.55 + (r() - 0.5) * 0.7, j: r() * 6.28, fx: 0, fz: 0 }); const f = Math.max(3, Math.round(n / 26)); for (let i = 0; i < f; i++) this.flags.push({ u, ox: (r() - 0.5) * (n / cols) * 1.7, oz: (r() - 0.5) * cols * 1.5, j: r() * 6 }); }
    const T = (this.clk = { value: 0 }), crowd = (geo, n, vertex, key) => { const mat = surface({ uniforms: { wt: T }, vertex, key }), depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), old = mat.onBeforeCompile, d0 = 'attribute float go;uniform float wt;\n'; mat.onBeforeCompile = (q) => { old(q); q.vertexShader = d0 + q.vertexShader; }; depth.onBeforeCompile = (q) => { q.uniforms.wt = T; q.vertexShader = d0 + q.vertexShader.replace('#include <project_vertex>', vertex + '\n#include <project_vertex>'); }; depth.customProgramCacheKey = () => key;
      const im = new THREE.InstancedMesh(geo, mat, n); im.go = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); geo.setAttribute('go', im.go); im.customDepthMaterial = depth; im.castShadow = im.receiveShadow = true; im.frustumCulled = false; sc.add(im); return im; };
    this.im = crowd(man.geometry(), this.men.length, 'float ph=wt*9.+instanceMatrix[3].x*3.+instanceMatrix[3].z*5.;float lg=max(0.,1.-position.y/.95)*sign(position.x)*step(abs(position.x),.3)*step(abs(position.z),.2);transformed.z+=lg*sin(ph)*.62*go;transformed.y+=max(lg*cos(ph),0.)*.3*go+abs(sin(ph))*.05*go;if(position.x>.25&&position.z>.3){float h=position.y-1.1;float a=1.25*go;transformed.y=1.1+h*cos(a);transformed.z=.34+h*sin(a);}if(position.y>2.05&&position.z<-.2)transformed.z+=sin(wt*6.+ph*.3+position.x*5.)*.09*position.x*2.4;', 'man');
    this.if = crowd(flag.geometry(), this.flags.length, 'float w=position.x*step(.04,position.x);float ph=wt*3.4+instanceMatrix[3].x+instanceMatrix[3].z*2.;transformed.z+=(sin(ph+position.y*1.7)*.34+sin(ph*1.9+position.y*3.1)*.12)*w;transformed.x-=abs(sin(ph*.5+position.y))*.12*w;', 'flag');
    this.tint(); this.puffs = new Puffs(260); sc.add(this.puffs.mesh); this.grey = new THREE.Color(0.8, 0.78, 0.74);
    this.tags = this.core.units.map((u) => { const d = document.createElement('div'), s2 = document.createElement('span'); s2.textContent = u.name.split(' ')[0] === 'M\u014dri' ? 'M\u014dri' : u.name.split(' ')[0]; d.append(s2); return d; }); $('names').replaceChildren(...this.tags);
    $('battle').hidden = false; $('orders').replaceChildren(...Object.keys(CARDS).map((id) => { const b = document.createElement('button'), s2 = document.createElement('small'); b.append(CARDS[id][0], s2); s2.textContent = intel[id] ? CARDS[id][1] : 'You never learned this secret.'; b.onclick = () => { if (this.core.play(id)) { sfx(id === 'A' ? 'cannon' : 'learn'); this.touched = -9; } }; b.dataset.id = id; return b; }));
  }
  dress(L, t) {
    const h = clamp(this.core.t / 60, 8, 15); this.scene.environmentIntensity = 1; this.sky(this.scene, h); this.sun.color.copy(env.sunCol); this.sun.intensity = env.power * lerp(1, 0.4, this.mist ?? 0); const f = this.focus; this.sun.target.position.set(f.x, 0, f.z); this.sun.position.copy(env.sunDir).multiplyScalar(320).add(this.sun.target.position); this.dome.position.set(this.camera.position.x, 0, this.camera.position.z);
    L.fog.copy(env.fog).lerp(new THREE.Color(0.5, 0.52, 0.52), (this.mist ?? 0) * 0.8); L.sunFog.copy(env.sunFog); L.sun.copy(env.sunDir); L.dens = lerp(0.0011, 0.016, this.mist ?? 0); L.fall = 0.022; L.base = 0; L.exposure = env.exposure * 1.02; L.warm = 0.55; L.sat = 0.95; L.storm = L.flash = L.hurt = L.night = L.blur = 0; L.t = t; L.rays = 0.5 * (1 - (this.mist ?? 0));
  }
  tint() { const c = new THREE.Color(); const of = (u) => c.set(u.side === 'E' ? (u.turned ? 0x7a9bb8 : 0x36506d) : u.state === 'hold' && (u.id === 'mori' || u.id === 'kobayakawa' || u.id === 'wakizaka') ? 0x9a7c58 : 0x94382a); this.men.forEach((m, i) => this.im.setColorAt(i, of(m.u))); this.flags.forEach((m, i) => this.if.setColorAt(i, of(m.u))); this.im.instanceColor.needsUpdate = this.if.instanceColor.needsUpdate = true; }
  look(dx, dy) { this.yaw -= dx * 0.004; this.pitch = clamp(this.pitch + dy * 0.003, 0.14, 1.2); this.touched = this.time; }
  zoom(d) { this.dist = clamp(this.dist * (1 + d), 60, 330); this.touched = this.time; }
  update(dt, w, h) {
    const b = this.core; this.time += dt; if (!b.result) { let left = dt * 2.7; while (left > 0) { b.step(Math.min(left, 0.25)); left -= 0.25; } } else if (!this.over) this.over = this.time;
    const fog = smooth(START + 55, START + 14, b.t); this.mist = fog; this.clk.value = this.time;
    if (b.log.length > this.shown) { const l = b.log[(this.shown = b.log.length) - 1]; $('btext').textContent = l.text; speak([{ by: 'narrator', text: l.text }], { wait: true }); this.tint(); if (l.focus) { const u = b.u(l.focus); this.aim.set(u.x * 0.8, 5, u.z * 0.8); this.aimTill = this.time + 7; } if (/start|turn|A|mori|kwest/.test(l.id)) sfx('alarm'); }
    if (this.time > (this.aimTill || 0)) this.aim.set(-24, 4, 12); this.focus.lerp(this.aim, 1 - Math.exp(-1.6 * dt));
    if (this.time - this.touched > 6) this.yaw += dt * 0.012;
    const fight = b.units.some((u) => u.contact && u.state === 'fight'); if (fight && Math.random() < dt * 1.6) sfx('guns');
    // soldiers follow their unit, jostle when engaged, scatter when it breaks
    const T = this.time, G = this.im.go.array, A = this.im.instanceMatrix.array, B = this.if.instanceMatrix.array;
    const put = (arr, i, x, y, z, ry, s) => { const c = Math.cos(ry) * s, q = Math.sin(ry) * s, o = i * 16; arr[o] = c; arr[o + 1] = 0; arr[o + 2] = -q; arr[o + 3] = 0; arr[o + 4] = 0; arr[o + 5] = s; arr[o + 6] = 0; arr[o + 7] = 0; arr[o + 8] = q; arr[o + 9] = 0; arr[o + 10] = c; arr[o + 11] = 0; arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1; };
    for (const u of b.units) { const f = b.u(u.foe); u.dir = u.state === 'rout' ? (u.side === 'W' ? -1.57 : 1.57) : f && u.state === 'fight' ? Math.atan2(f.x - u.x, f.z - u.z) : u.side === 'W' ? 1.57 : -1.57; if (u.id === 'mori' && u.state === 'hold') u.dir = -1.9; u.vd = u.vd === undefined ? u.dir : u.vd + Math.atan2(Math.sin(u.dir - u.vd), Math.cos(u.dir - u.vd)) * Math.min(1, dt * 2); }
    const place = (m, scale) => { const u = m.u, a = u.vd, s = Math.sin(a), c = Math.cos(a), rout = u.state === 'rout'; const act = u.contact && u.state === 'fight'; let f = m.ox, q = m.oz; if (act) { f += Math.sin(T * 2.6 + m.j) * 0.9 + 2.5; q += Math.cos(T * 2 + m.j * 2) * 0.5; } if (rout) { u.rt ??= T; const k = (T - u.rt) * 1.4; f += k * (1 + Math.sin(m.j) * 0.8); q += Math.sin(m.j * 3) * k * 2.2; } return [u.x + s * f + c * q, u.z + c * f - s * q, a]; };
    this.men.forEach((m, i) => { const alive = m.i < m.n * (m.u.men / m.u.full); if (!alive) { put(A, i, 0, -50, 0, 0, 0.001); return; } const [x, z, a] = place(m); const run = m.u.state === 'rout' || (m.u.state === 'fight' && !m.u.contact); put(A, i, x, ground(x, z) + 0, z, a + Math.sin(m.j) * 0.2, 1.05); G[i] = run ? 1 : m.u.contact && m.u.state === 'fight' ? 0.75 : 0; }); this.im.go.needsUpdate = true;
    this.flags.forEach((m, i) => { const [x, z, a] = place(m); put(B, i, x, ground(x, z), z, a + 1.57 + Math.sin(T * 2 + m.j) * 0.18, m.u.state === 'rout' && T - (m.u.rt || T) > 5 ? 0.001 : 1.25); });
    this.im.instanceMatrix.needsUpdate = this.if.instanceMatrix.needsUpdate = true;
    for (const u of b.units) if (u.contact && u.state === 'fight') for (let k = Math.random() < dt * 5 ? 1 : 0; k > 0 && this.smoke.length < 84; k--) this.smoke.push({ x: u.x + Math.sin(u.vd) * 9 + (Math.random() - 0.5) * 12, z: u.z + Math.cos(u.vd) * 9 + (Math.random() - 0.5) * 34, t: 0, s: 1.3 + Math.random() * 1.6, l: 7 + Math.random() * 5 });
    this.puffs.begin(); this.smoke = this.smoke.filter((s) => (s.t += dt) < s.l); for (const s of this.smoke) for (let q = 0; q < 3; q++) { const k = s.t / s.l; this.puffs.put(s.x + s.t * 1.3 + Math.sin(q * 2.1 + s.s * 9) * s.s * (0.7 + k * 2), ground(s.x, s.z) + 1.4 + s.t * (0.4 + q * 0.12) + q * 0.5, s.z + Math.cos(q * 2.1 + s.s * 9) * s.s * (0.7 + k * 2), s.s * (0.9 + k * 3.4), this.grey, 0.62 * Math.min(1, s.t * 5) * (1 - k) ** 1.4); } this.puffs.end();
    const portrait = h > w ? 1.5 : 1; this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    const D = this.dist * portrait, cp = Math.cos(this.pitch); this.camera.position.set(this.focus.x - Math.sin(this.yaw) * cp * D, this.focus.y + Math.sin(this.pitch) * D, this.focus.z - Math.cos(this.yaw) * cp * D); this.camera.position.y = Math.max(this.camera.position.y, ground(this.camera.position.x, this.camera.position.z) + 6); this.camera.lookAt(this.focus);
    const V = new THREE.Vector3(), set = [], N = (this.beat = (this.beat || 0) + 1) % 20 === 1 ? (this.notice = $('btext').getBoundingClientRect()) : this.notice; this.camera.updateMatrixWorld(); b.units.forEach((u, i) => { const t = this.tags[i]; V.set(u.x, ground(u.x, u.z) + 13, u.z).project(this.camera); const off = V.z > 1 || Math.abs(V.x) > 1 || Math.abs(V.y) > 1 || u.state === 'rout' || fog > 0.6 || ((0.5 - V.y * 0.5) * h > N.top - 14 && (0.5 - V.y * 0.5) * h < N.bottom + 26 && Math.abs((V.x * 0.5 + 0.5) * w - (N.left + N.right) / 2) < N.width / 2 + 40); t.style.display = off ? 'none' : ''; if (!off) { const tx = ((V.x * 0.5 + 0.5) * w) | 0; let ty = ((0.5 - V.y * 0.5) * h) | 0; for (let q = 0; q < 6; q++) { const hit = set.find((k) => Math.abs(k[0] - tx) < 78 && Math.abs(k[1] - ty) < 21); if (!hit) break; ty = hit[1] - 22; } set.push([tx, ty]); t.style.transform = `translate(${tx}px,${ty}px)`; t.style.setProperty('--c', u.side === 'E' ? '#4f8bc9' : u.state === 'hold' ? '#d9a56a' : '#c8402a'); } });
    // readouts
    const E = b.units.filter((u) => u.side === 'E' && u.state !== 'rout').reduce((n, u) => n + u.men, 0), W = b.units.filter((u) => u.side === 'W' && u.state !== 'rout').reduce((n, u) => n + u.men, 0);
    $('bclock').textContent = clock(b.t); $('barE').style.width = `${(E / (E + W)) * 100}%`; $('barW').style.width = `${(W / (E + W)) * 100}%`; $('barText').textContent = `East ${Math.round(E / 100) * 100} men, west ${Math.round(W / 100) * 100}, of whom ${Math.round(b.units.filter((u) => u.side === 'W' && u.state === 'hold').reduce((n, u) => n + u.men, 0) / 100) * 100} have not moved`;
    for (const k of $('orders').children) { k.disabled = !b.can(k.dataset.id); if (b.used['card' + k.dataset.id]) k.lastChild.textContent = 'Done.'; }
    if (this.over && this.time - this.over > 6 && !this.closed) { this.closed = true; $('battle').hidden = true; this.done({ ...b.result, when: `${clock(b.result.t)} in the ${b.result.t < 720 ? 'morning' : 'afternoon'}` }); }
  }
}
export { touch, damp };
