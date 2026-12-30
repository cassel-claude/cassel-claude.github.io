// Everyone on foot: how they look, how they move, and how watchmen think.
// Bodies start from the public-domain MakeHuman figure; every costume is original, cut and draped offline (see CREDITS.md).
import * as THREE from '../vendor/three.module.min.js';
import { angDiff, clamp, damp, lerp, rng } from './util.js';
import { clearView, groundAt, inZone, inCover, resolve } from './world.js';
import { noticeRate } from './stealth.js';
import { TEX, bumpGLSL, layers, touch } from './gfx.js';
import { FOOT, Gait, addToes, limbs } from './walk.js';

// ---------------------------------------------------------------- the wardrobe file
const FOLK = { kinds: {} }, SKINS = ['cauc', 'youngm', 'oldm', 'youngf', 'oldf', 'short', 'strand', 'bits'];
let flesh;
async function unpack() { const s = atob((await import('../tex/folk.js')).default), z = new Uint8Array(s.length); for (let i = 0; i < z.length; i++) z[i] = s.charCodeAt(i); return new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }
export async function loadFolk() {
  const [b, tex] = await Promise.all([unpack(), layers(SKINS.map((n) => 'p_' + n), touch ? 512 : 1024, true)]);
  const n = new Uint32Array(b, 4, 1)[0], h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n))), o = 8 + n; Object.assign(FOLK, { bones: [...h.bones, 'toeL', 'toeR'], parent: [...h.parent, FOOT, FOOT + 1] });
  for (const [k, d] of Object.entries(h.kinds)) {
    const v = d.n, p = new Int16Array(b, o + d.p, v * 4), q = new Int8Array(b, o + d.nn, v * 4), t = new Int16Array(b, o + d.u, v * 2), P = new Float32Array(v * 3), N = new Float32Array(v * 3), U = new Float32Array(v * 2), L = new Float32Array(v);
    for (let i = 0; i < v; i++) { for (let j = 0; j < 3; j++) { P[i * 3 + j] = p[i * 4 + j] / 1e4; N[i * 3 + j] = q[i * 4 + j] / 127; } U[i * 2] = t[i * 2] / 2048; U[i * 2 + 1] = t[i * 2 + 1] / 2048; L[i] = p[i * 4 + 3]; }
    const si = new Uint8Array(b, o + d.si, v * 4), sw = new Uint8Array(b, o + d.sw, v * 4); addToes(d.J, P, si, sw);
    const g = new THREE.BufferGeometry(), a = (name, arr, size, norm) => g.setAttribute(name, new THREE.BufferAttribute(arr, size, norm)); a('position', P, 3); a('normal', N, 3); a('uv', U, 2); a('layer', L, 1); a('tint', new Uint8Array(b, o + d.c, v * 4), 4, true); a('skinIndex', si, 4); a('skinWeight', sw, 4, true); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, o + d.f, d.t * 3), 1));
    const J = d.J, limb = limbs(J); FOLK.kinds[k] = { g, J, top: d.top, inv: J.map((j) => new THREE.Matrix4().makeTranslation(-j[0], -j[1], -j[2])), limb, thigh: limb[0].a, calf: limb[0].b };
  }
  flesh = dress(tex);
}
function dress(tex) { // skin, cloth, hair, lacquer and eyes in one material
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, metalness: 0, alphaToCoverage: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { sC: { value: TEX.surfC }, sN: { value: TEX.surfN }, pC: { value: tex } });
    s.vertexShader = 'attribute float layer;attribute vec4 tint;varying vec2 vT;varying float vL;varying vec4 vK;varying vec3 vRp,vRn;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvT=uv;vL=layer;vK=vec4(tint.rgb*tint.rgb*2.,tint.a);vRp=position;vRn=normal;');
    s.fragmentShader = `uniform highp sampler2DArray sC,sN,pC;varying vec2 vT;varying float vL;varying vec4 vK;varying vec3 vRp,vRn;${bumpGLSL}float isSkin,isCloth,shine;vec2 sT;vec3 tn;\n` + s.fragmentShader
      .replace('#include <color_fragment>', `float L=floor(vL+.5);bool body=L>19.5;vec3 an=abs(vRn);vec2 pr=an.y>max(an.x,an.z)?vRp.xz:an.x>an.z?vRp.zy:vRp.xy;bool wrap=L==9.||L==10.||L==0.||L==14.;sT=wrap?pr*(L==10.?1.6:5.):vT;float sl=body?0.:L;vec2 gx=dFdx(wrap?vRp.xy+vRp.zx:vT)*(wrap?5.:1.),gy=dFdy(wrap?vRp.xy+vRp.zx:vT)*(wrap?5.:1.);
        vec3 tc=textureGrad(sC,vec3(sT,sl),gx,gy).rgb;tn=textureGrad(sN,vec3(sT,sl),gx,gy).rgb;vec4 pc=texture(pC,vec3(vT,body?L-20.:0.));isSkin=step(19.5,L)*step(L,24.5);isCloth=step(8.5,L)*step(L,10.5);shine=L<.5?.42:1.;
        if(!body)diffuseColor.rgb=vK.rgb*min(tc*4.1,vec3(2.5));else if(L<24.5){float g=dot(pc.rgb,vec3(.4,.5,.1));diffuseColor.rgb=mix(vec3(g),pc.rgb,.74)*vK.rgb*vec3(.80,.80,.79);}else if(L<25.5){diffuseColor.rgb=pc.rgb*vK.rgb*1.5;}else if(L<26.5){diffuseColor.rgb=vK.rgb*(.35+pc.r*3.2);}else diffuseColor.rgb=pc.rgb*vK.rgb;
        if(L>24.5&&L!=26.){float a=pc.a;diffuseColor.a=clamp((a-.4)/max(fwidth(a),.001)+.5,0.,1.);if(diffuseColor.a<.1)discard;}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=body?(L<24.5?.52:L<26.5?.42:.12):L<.5?.38:clamp(tn.b,.45,1.);')
      .replace('#include <normal_fragment_maps>', 'if(!body&&L>.5)normal=bump(normal,-vViewPosition,sT,(tn.xy*2.-1.)*.55);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\nfloat ao=mix(1.,vK.a,.8);float nv=1.-abs(dot(normal,normalize(vViewPosition)));reflectedLight.indirectDiffuse*=ao*(1.+isCloth*nv*nv*.7);reflectedLight.indirectSpecular*=ao*ao*(isCloth>.5?.3:1.);reflectedLight.directSpecular*=ao;reflectedLight.directDiffuse*=mix(.45,1.,ao);
        #if NUM_DIR_LIGHTS>0
        if(isSkin>.5){float w=dot(normal,directionalLights[0].direction);reflectedLight.directDiffuse+=diffuseColor.rgb*directLight.color*vec3(.075,.03,.018)*smoothstep(-.35,.1,w)*smoothstep(.55,.05,w)*ao;}
        #endif`);
  };
  return m;
}
function clothe(kind, bones) { const k = FOLK.kinds[kind], m = new THREE.SkinnedMesh(k.g, flesh); m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.75); m.bind(new THREE.Skeleton(bones, k.inv), new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.layers.set(1); return m; }

// ---------------------------------------------------------------- movement
const LONG = { shino: 1, widow: 1, wife: 1, padre: 1, merchant: 0.8, headman: 0.7 }, ARMED = { guard: 1, camp: 1, isle: 1 };
export class Person {
  constructor(kind, x, z, ry = 0) {
    this.kind = kind; this.x = x; this.z = z; this.ry = ry; this.speed = 0; this.crouch = 0; this.down = 0; this.swim = 0; this.v = 0; this.t = Math.random() * 60; this.act = 0; this.talk = 0;
    const k = (this.k = FOLK.kinds[kind]), g = (this.group = new THREE.Group()); g.rotation.order = 'YXZ'; this.b = {}; // so that falling and swimming tip the body forward or back, whichever way it faces
    const bones = FOLK.bones.map((n, i) => { const b = new THREE.Bone(), j = k.J[i], q = FOLK.parent[i]; b.name = n; b.position.set(j[0] - (q < 0 ? 0 : k.J[q][0]), j[1] - (q < 0 ? 0 : k.J[q][1]), j[2] - (q < 0 ? 0 : k.J[q][2])); this.b[n] = b; return b; });
    bones.forEach((b, i) => (FOLK.parent[i] < 0 ? g : bones[FOLK.parent[i]]).add(b)); this.bones = bones; this.gait = new Gait(k); g.add((this.skin = clothe(kind, bones))); if (kind !== 'pilot' && kind !== 'shino') g.scale.setScalar(0.975 + Math.abs(Math.sin(x * 12.9 + z * 7.1)) * 0.05);
    this.y = groundAt(x, z, 1e9); this.pose(0);
  }
  pose(dt) {
    const b = this.b, long = LONG[this.kind] || 0, armed = ARMED[this.kind]; this.v = dt ? damp(this.v, this.speed, 11, dt) : this.speed; this.t += dt; const T = this.t, c = this.crouch;
    this.act = damp(this.act, this.alarm ? 1 : 0, 7, dt); this.talk = damp(this.talk, this.talking ? 1 : 0, 5, dt);
    const far = Person.eye ? Math.hypot(this.x - Person.eye.x, this.z - Person.eye.z) : 0, ground = this.aboard || far > 45 ? null : (x, z) => Math.max(groundAt(x, z, this.y + 0.3), -1.15);
    const { w, idle } = this.gait.move(this, this.v, dt, { reach: 1 - long * 0.36, ground, fine: far < 16 }), still = 1 - w;
    if (this.swim) ['L', 'R'].forEach((s, i) => { const q = this.swim, u = Math.sin(T * 7 + i * Math.PI); b['thigh' + s].rotation.x = lerp(b['thigh' + s].rotation.x, 0.1 + u * 0.3, q); b['calf' + s].rotation.x = lerp(b['calf' + s].rotation.x, 0.22 - u * 0.18, q); b['foot' + s].rotation.x = lerp(b['foot' + s].rotation.x, 0.85, q); });
    b.chest.rotation.x += idle * 0.01 + c * 0.2; b.spine.rotation.x += c * 0.26; b.neck.rotation.x -= c * 0.26; b.head.rotation.x += -c * 0.3 + this.talk * Math.sin(T * 3.1) * 0.06; b.head.rotation.y += Math.sin(T * 0.43) * 0.12 * still * (1 - this.talk); b.head.rotation.z += this.talk * Math.sin(T * 1.9) * 0.05;
    ['L', 'R'].forEach((s, i) => { const free = 1 - this.k.limb[i].busy; b['arm' + s].rotation.x += (idle * 0.01 - c * 0.35) * free; b['fore' + s].rotation.x -= c * 0.45 * free; });
    if (this.talk > 0.01) { const q = this.talk, u = 0.5 + 0.5 * Math.sin(T * 2.3); b.armR.rotation.x -= q * (0.25 + 0.25 * u) * (armed ? 0 : 1); b.foreR.rotation.x -= q * (0.35 + 0.35 * Math.sin(T * 2.9)) * (armed ? 0 : 1); b.armL.rotation.x -= q * 0.12 * u; b.foreL.rotation.x -= q * 0.2 * u; }
    if (armed) { const q = this.act; b.armR.rotation.x += q * 0.55; b.foreR.rotation.x += q * 0.2; b.prop.rotation.set(q * 1.36 - (b.armR.rotation.x + b.foreR.rotation.x + b.chest.rotation.x + b.spine.rotation.x + b.root.rotation.x), 0, 0); b.armL.rotation.x -= q * 0.7; b.foreL.rotation.x -= q * 0.95; b.foreL.rotation.y = -q * 0.5; }
    this.group.position.set(this.x, this.y, this.z); this.group.rotation.set(0, this.ry, 0);
    if (this.swim) { const q = this.swim, u = T * 4.2; this.group.rotation.x = 1.2 * q; this.group.position.y += 0.35 * q; this.group.position.x -= Math.sin(this.ry) * 0.8 * q; this.group.position.z -= Math.cos(this.ry) * 0.8 * q; b.neck.rotation.x -= 0.5 * q; b.head.rotation.x -= 0.4 * q; b.armL.rotation.x = lerp(b.armL.rotation.x, -1.6 + Math.sin(u) * 1.3, q); b.armR.rotation.x = lerp(b.armR.rotation.x, -1.6 - Math.sin(u) * 1.3, q); }
    if (this.down) { // flat on the back, arms fallen open, the spear beside the hand
      const q = this.down; this.group.rotation.x = -1.5 * q; this.group.position.y += 0.13 * q; const to = (n, x, y, z) => { const e = b[n].rotation; e.set(lerp(e.x, x, q), lerp(e.y, y, q), lerp(e.z, z, q)); };
      to('armL', 0.12, 0, 0.75); to('foreL', -0.1, 0, 0.1); to('armR', 0.1, 0, -0.5); to('foreR', armed ? 1.2 : -0.25, 0, 0); to('thighL', 0.05, 0.15, 0.1); to('thighR', -0.3, -0.2, -0.12); to('calfR', 0.55, 0, 0); to('calfL', 0.05, 0, 0); to('footL', 0.45, 0.3, 0); to('footR', 0.3, -0.4, 0); to('head', 0.05, 0.6, 0); if (armed) to('prop', -1.3, 0, 0.35);
    }
  }
  face(x, z, dt, rate = 7) { this.ry += angDiff(this.ry, Math.atan2(x - this.x, z - this.z)) * (1 - Math.exp(-rate * dt)); }
  walk(tx, tz, v, dt) {
    const d = Math.hypot(tx - this.x, tz - this.z); if (d < 0.35) { this.speed = 0; return true; }
    this.face(tx, tz, dt); const px = this.x, pz = this.z, go = Math.min(v * dt, d);
    this.x += Math.sin(this.ry) * go; this.z += Math.cos(this.ry) * go; resolve(this, 0.34, this.y);
    this.speed = v; this.stuck = Math.hypot(this.x - px, this.z - pz) < go * 0.35 ? (this.stuck || 0) + dt : 0;
    this.y = damp(this.y, Math.max(groundAt(this.x, this.z, this.y + 0.5), -0.6), 14, dt);
    return false;
  }
}

// The straw hat and rain cape that let a tall foreigner pass at a distance.
export function strawDisguise(p) { const m = clothe('straw', p.bones); p.group.add(m); return m; }

// ---------------------------------------------------------------- watchmen
export class Guard extends Person {
  constructor(kind, route, opt = {}) {
    super(kind, route[0][0], route[0][1], opt.ry || 0);
    Object.assign(this, { route, i: 0, wait: 1 + Math.random() * 2, state: 'patrol', sus: 0, homeRy: opt.ry || 0, guard: true, hailed: -99, lost: 0, r: rng(route[0][0] * 31 + route[0][1]) });
  }
  tell(x, z) { if (this.state === 'patrol' || this.state === 'look') { this.state = 'look'; this.goal = { x, z }; this.wait = 2.6; this.sus = Math.max(this.sus, 0.3); } }
  update(dt, g) {
    if (this.state === 'down') { this.speed = 0; this.down = damp(this.down, 1, 6, dt); this.sus = 0; this.pose(dt); return; }
    const p = g.player, dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz);
    const strict = inZone(p.x, p.z) || g.wanted > 0;
    let rate = 0;
    if (g.canBeSeen && d < 32) {
      const alarm = this.state === 'chase';
      rate = noticeRate({ dx, dz, facing: this.ry, night: g.night, crouch: p.crouch > 0.5, hidden: p.crouch > 0.5 && inCover(p.x, p.z), disguise: p.disguise && !alarm, alarm });
      if (rate > 0 && !clearView(this.x, this.y + 1.6, this.z, p.x, p.y + (p.crouch > 0.5 ? 0.8 : 1.4), p.z)) rate = 0;
      if (!strict && !alarm) rate *= p.crouch > 0.5 || p.speed > 4 ? 0.5 : 0; // on the open road a stranger is only stared at
      if (p.passUntil > g.time) rate *= 0.12;
    }
    this.sees = rate > 0;
    this.sus = clamp(this.sus + (rate > 0 ? rate * dt : -dt * (this.state === 'patrol' ? 0.28 : 0.12)), 0, 1);
    this.alarm = this.state === 'chase';
    if (this.state !== 'chase' && this.sus >= 1) {
      if (p.disguise && g.time - this.hailed > 45 && d > 2 && g.wanted <= 0) { this.hailed = g.time; g.hail(this); }
      else this.raise(g);
    }
    if (this.state === 'patrol') {
      if (this.sus > 0.45) { this.speed = 0; this.face(p.x, p.z, dt, 4); if (this.sus > 0.7) this.tell(p.x, p.z); }
      else if (this.route.length > 1) {
        if (this.wait > 0) { this.wait -= dt; this.speed = 0; if (this.wait > 0.8) this.ry += Math.sin(g.time * 0.9 + this.i) * dt * 0.5; }
        else if (this.walk(this.route[this.i][0], this.route[this.i][1], 1.45, dt) || this.stuck > 2) { this.i = (this.i + 1) % this.route.length; this.wait = 1.5 + this.r() * 3; this.stuck = 0; }
      } else if (Math.hypot(this.x - this.route[0][0], this.z - this.route[0][1]) > 0.5) this.walk(this.route[0][0], this.route[0][1], 1.45, dt);
      else { this.speed = 0; this.ry += angDiff(this.ry, this.homeRy + Math.sin(g.time * 0.35 + this.route[0][0]) * 0.75) * dt * 1.5; }
    } else if (this.state === 'look') {
      if (this.walk(this.goal.x, this.goal.z, 2.1, dt) || this.stuck > 1.2) { this.speed = 0; this.wait -= dt; this.ry += Math.sin(g.time * 2.2) * dt * 1.5; if (this.wait <= 0) this.state = 'patrol'; }
    } else if (this.state === 'chase') {
      if (rate > 0) { this.lost = 0; this.goal = { x: p.x, z: p.z }; } else this.lost += dt;
      g.wanted = Math.max(g.wanted, 4);
      if (this.stuck > 0.5) { this.ry += 1.1; this.x += Math.sin(this.ry) * dt * 4; this.z += Math.cos(this.ry) * dt * 4; resolve(this, 0.34, this.y); }
      const at = this.walk(this.goal.x, this.goal.z, 5.0, dt);
      if (d < 1.5 && Math.abs(this.y - p.y) < 1.6) { this.speed = 0; this.hit = (this.hit || 0) + dt; if (this.hit > 0.55) { this.hit = -0.6; g.hurt(this); } } else this.hit = 0;
      if (this.lost > 5 || (at && this.lost > 2.5)) { this.state = 'look'; this.sus = 0.6; this.wait = 5; this.lost = 0; }
    }
    this.pose(dt);
  }
  raise(g) { this.state = 'chase'; this.lost = 0; this.goal = { x: g.player.x, z: g.player.z }; g.alarm(this); }
}
