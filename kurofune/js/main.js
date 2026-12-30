import * as THREE from '../vendor/three.module.min.js';
import { clamp, damp, lerp, smooth, angDiff } from './util.js';
import { height, slope } from './terrain.js';
import * as W from './world.js';
import { Person, strawDisguise } from './people.js';
import { Boat, Patrol, makeShip, sailStep, windShare } from './ships.js';
import { Learner } from './language.js';
import { Story, newState } from './story.js';
import { UI, $, touch } from './ui.js';
import { Mesher, INK, solid } from './mesher.js';
import { noiseRadius } from './stealth.js';
import { startAudio, tickAudio, sfx } from './audio.js';
import { BattleView } from './battle.js';

const KEY = 'kurofune.v1', store = { get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }, set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private window: play on without saving */ } } };
const V3 = THREE.Vector3;

// ---------------------------------------------------------------- picture: ink lines, flat tones, paper
class Print {
  constructor(r) {
    this.r = r; this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: touch ? 2 : 4, depthTexture: new THREE.DepthTexture(4, 4) });
    this.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { c: { value: this.rt.texture }, d: { value: this.rt.depthTexture }, px: { value: new THREE.Vector2() }, nf: { value: new THREE.Vector2() }, t: { value: 0 }, rain: { value: 0 }, flash: { value: 0 }, hurt: { value: 0 } },
      vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 u;uniform sampler2D c,d;uniform vec2 px,nf;uniform float t,rain,flash,hurt;
      float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
      float D(vec2 o){return texture2D(d,u+o*px).r;}
      void main(){vec3 k=texture2D(c,u).rgb;float a=D(vec2(0.)),z=nf.x*nf.y/(nf.y-a*(nf.y-nf.x));
        // second difference of depth: flat surfaces cancel out, silhouettes and creases stay
        float e=abs(D(vec2(1,0))+D(vec2(-1,0))-2.*a)+abs(D(vec2(0,1))+D(vec2(0,-1))-2.*a);e*=nf.y/(nf.x*nf.y)*nf.x*z*1.;e=e*(nf.y-nf.x)/nf.y/nf.x;
        float ink=smoothstep(.05,.22,e)*exp(-z*.0085)*step(a,.99999);
        k=max(k,0.);k=k/(1.+max(max(k.r,k.g),k.b)*.22)*1.16; // gentle shoulder
        k=mix(k*12.92,1.055*pow(k,vec3(1./2.4))-.055,step(.0031308,k));
        float l=dot(k,vec3(.3,.59,.11)),n=ns(u/px*.42)*.5+ns(u/px*vec2(.05,.9))*.5;
        float q=(floor(l*9.+.5+(n-.5)*.35)/9.);k*=mix(1.,(q+.02)/(l+.02),.3); // printed in steps
        k=mix(vec3(dot(k,vec3(.3,.59,.11))),k,1.1);
        k=mix(k,k*vec3(.13,.11,.12),ink*.82);k*=.965+n*.07;
        if(rain>0.){vec2 q=u/px;for(int i=0;i<2;i++){float f=float(i);q.x+=q.y*(.16+f*.05);float cx=floor(q.x/(1.6+f)),h1=hs(vec2(cx,3.+f));float y=fract(q.y/(260.+f*140.)+t*(2.6+f)+h1*7.);k=mix(k,vec3(.8,.85,.86),step(.945+f*.02,h1)*step(y,.34)*rain*(.42-f*.14));}}
        k+=flash*vec3(.6,.65,.7);vec2 v=u-.5;k=mix(k,vec3(.65,.14,.08),hurt*smoothstep(.25,.75,length(v)));gl_FragColor=vec4(k,1.);}` });
    this.s = new THREE.Scene(); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); q.frustumCulled = false; this.s.add(q); this.cam = new THREE.Camera();
  }
  size(w, h) { this.rt.setSize(w, h); this.mat.uniforms.px.value.set(1 / w, 1 / h); }
  draw(scene, cam) { this.mat.uniforms.nf.value.set(cam.near, cam.far); this.r.setRenderTarget(this.rt); this.r.render(scene, cam); this.r.setRenderTarget(null); this.r.render(this.s, this.cam); }
}

// ---------------------------------------------------------------- input
const keys = new Set(), tap = new Set(), stick = { x: 0, y: 0 };
let lookX = 0, lookY = 0;
function bindInput(g) {
  const cv = $('view');
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; const k = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(k) && g.mode !== 'title') e.preventDefault();
    if (e.repeat) return;
    if (k === 'Escape' || ((k === 'KeyJ' || k === 'Tab' || k === 'KeyM') && g.ui.reading)) { if (g.ui.reading) { g.ui.closeJournal(); return; } }
    if (g.ui.shadeDone && (k === 'Space' || k === 'KeyE')) { g.ui.shadeDone(); return; }
    if (g.ui.advance && (k === 'Space' || k === 'KeyE')) { e.preventDefault(); g.ui.advance(); return; }
    if (g.ui.pick && /^Digit[1-9]$/.test(k)) { g.ui.pick(+k[5] - 1); return; }
    if (g.ui.busy || g.mode === 'title') return;
    if (k === 'KeyJ' || k === 'Tab') g.ui.openJournal(); if (k === 'KeyM') g.ui.openJournal('map');
    keys.add(k); tap.add(k);
  });
  addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  let drag = null; const sticks = new Map();
  cv.addEventListener('pointerdown', (e) => {
    startAudio(); if (g.mode === 'title') return;
    if (e.pointerType === 'mouse') { if (g.mode !== 'battle' && !g.ui.busy) cv.requestPointerLock?.()?.catch?.(() => {}); drag = [e.clientX, e.clientY]; try { cv.setPointerCapture(e.pointerId); } catch { /* lock already took it */ } return; }
    const left = e.clientX < innerWidth * 0.42 && e.clientY > innerHeight * 0.35 && g.mode !== 'battle'; sticks.set(e.pointerId, { left, x: e.clientX, y: e.clientY }); cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') { if (document.pointerLockElement === cv) { lookX += e.movementX; lookY += e.movementY; } else if (drag) { lookX += e.clientX - drag[0]; lookY += e.clientY - drag[1]; drag = [e.clientX, e.clientY]; } return; }
    const s = sticks.get(e.pointerId); if (!s) return;
    if (s.left) { const dx = (e.clientX - s.x) / 52, dy = (e.clientY - s.y) / 52, m = Math.max(1, Math.hypot(dx, dy)); stick.x = dx / m; stick.y = dy / m; $('stick').firstElementChild.style.transform = `translate(${stick.x * 36}px,${stick.y * 36}px)`; } else { lookX += (e.clientX - s.x) * 1.7; lookY += (e.clientY - s.y) * 1.5; s.x = e.clientX; s.y = e.clientY; }
  });
  const up = (e) => { drag = null; const s = sticks.get(e.pointerId); if (s?.left) { stick.x = stick.y = 0; $('stick').firstElementChild.style.transform = ''; } sticks.delete(e.pointerId); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { if (g.mode === 'battle') g.battle.zoom(e.deltaY * 0.0008); else g.zoom = clamp(g.zoom + e.deltaY * 0.001, 0.6, 1.7); }, { passive: true });
  $('prompt').onclick = () => tap.add('KeyE');
}
function padKeys(mode) { // thumb buttons for the current mode
  const k = mode === 'sail' ? [['KeyW', 'More sail'], ['Space', 'Fire'], ['KeyS', 'Less sail'], ['KeyL', 'Lanterns']] : [['KeyC', 'Crouch'], ['KeyQ', 'Pebble'], ['KeyH', 'Straw hat'], ['KeyE', 'Act']];
  $('keys').replaceChildren(...k.map(([code, name]) => { const b = document.createElement('button'); b.textContent = name; b.dataset.k = code; b.onpointerdown = (e) => { e.preventDefault(); startAudio(); tap.add(code); }; return b; }));
}
const HELP = touch ? 'Left thumb moves; push all the way to run.\nRight thumb looks around.\nCrouch in tall grass to vanish.\nAt sea the left thumb steers and the buttons set sail.' : 'Move: W A S D. Look: mouse (click the view first).\nRun: Shift. Crouch: C. In tall grass, crouching hides you.\nAct: E. Pebble to distract: Q. Straw hat on or off: H.\nJournal: J. Chart: M.\nAt sea: W and S set sail, A and D steer, Space fires the broadside you are looking along, L douses the lanterns.';

// ---------------------------------------------------------------- the game
class Game {
  constructor() {
    this.S = newState(); this.learn = new Learner(); this.mode = 'title'; this.time = 0; this.hour = 5.9; this.people = {}; this.guards = []; this.fires = W.fires; this.wanted = 0; this.night = 0; this.storm = 0; this.amp = 1; this.freeze = false; this.zoom = 1; this.yaw = 0; this.pitch = 0.16; this.wind = { to: Math.PI, force: 1 }; this.fx = []; this.balls = []; this.strength = 3; this.mend = 0; this.hurtFlash = 0; this.flash = 0; this.autosave = 0; this.idleLook = 9; this.marks = [];
    this.ui = new UI(); this.ui.bind(this);
  }
  floor(x, z) { return Math.max(W.groundAt(x, z, this.player?.y ?? 99), -1.15); }

  async boot() {
    const step = (t) => { $('load').textContent = t; return new Promise((r) => setTimeout(r, 16)); };
    const r = (this.r = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' })); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false;
    this.scale = Math.min(devicePixelRatio || 1, touch ? 1.3 : 1.6); this.dense = touch ? 0.5 : 1; this.print = new Print(r);
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.2, 1500); const s = (this.scene = new THREE.Scene()); s.fog = new THREE.Fog(0xffffff, 90, 640);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x887755, 1); const sun = (this.sun = new THREE.DirectionalLight(0xffffff, 2)); sun.castShadow = true; sun.shadow.mapSize.setScalar(touch ? 1024 : 2048); const sc = sun.shadow.camera; sc.near = 1; sc.far = 260; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06; s.add(this.hemi, sun, sun.target);
    this.lampLights = [0, 1, 2, 3].map(() => { const l = new THREE.PointLight(0xffa24d, 0, 17, 1.6); s.add(l); return l; });
    await step('Raising the hills…'); this.sky = W.makeSky(); this.water = W.makeWater(); s.add(this.sky, this.water, W.makeGround());
    await step('Building the castle…'); W.addBuildings(s);
    await step('Planting the woods…'); W.plantAll(s, this.dense);
    await step('Waking the village…');
    this.player = new Person('pilot', W.P.start.x, W.P.start.z, 1.57); Object.assign(this.player, { crouch: 0, disguise: false, passUntil: 0 }); s.add(this.player.group); this.straw = strawDisguise(); this.straw.visible = false; this.player.body.add(this.straw);
    this.ship = new Boat('zeevalk', W.PIERS.village.ship.x, W.PIERS.village.ship.z, 0); this.ship.dark = false; s.add(this.ship.g);
    this.nau = makeShip('nau'); this.nau.g.position.set(W.BLACK_SHIP.x, 1.2, W.BLACK_SHIP.z); this.nau.g.rotation.y = Math.PI; s.add(this.nau.g);
    this.patrols = [new Patrol([[-50, 130], [60, 105], [150, 140], [50, 185]]), new Patrol([[130, 175], [265, 165], [300, 235], [280, 170]])]; this.patrols.forEach((b) => s.add(b.g));
    const pm = new Mesher(3); pm.vary = 0.02; pm.blob(0, 0, 0, 1, 0xffffff, 0.8, 0.2); this.puffs = new THREE.InstancedMesh(pm.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true }), 70); this.puffs.frustumCulled = false; s.add(this.puffs);
    const bm = new Mesher(4); bm.blob(0, 0, 0, 1, 0x22201f, 1, 0); this.ballMesh = new THREE.InstancedMesh(bm.geometry(), solid, 12); this.ballMesh.frustumCulled = false; s.add(this.ballMesh);
    const fm = new Mesher(6); fm.cyl(0, 0, 0, 1.3, 0, 7, 6, 0xff9a3c).cyl(0.7, 0, 0.5, 0.9, 0, 5, 5, 0xffd76a).cyl(-0.8, 0, -0.3, 0.8, 0, 4.4, 5, 0xffb84e); this.beacon = new THREE.Mesh(fm.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })); this.beacon.position.set(W.P.village.x + 9, 1.5, W.P.village.z + 36); s.add(this.beacon);
    const lm = new Mesher(5); lm.box(0, 0, 0, 0.5, 0.05, 0.36, INK.plaster).box(0, 0.05, -0.06, 0.34, 0.01, 0.05, INK.lacquer).box(0, 0.05, 0.06, 0.34, 0.01, 0.05, INK.lacquer); const lg = lm.geometry();
    this.leafMeshes = [['shrine', W.P.shrine.x - 3, W.P.shrine.z - 4], ['tea', W.P.tea.x - 5.4, W.P.tea.z + 1.6], ['barracks', W.P.castle.x + 21.5, W.P.castle.z + 16], ['mission', 172, 306.6]].map(([id, x, z]) => { const m = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ vertexColors: true })); m.position.set(x, height(x, z) + 0.9, z); s.add(m); return { id, m }; });
    this.story = new Story(this); this.story.cast(s); this.learn.onLearn = (id) => this.onLearn(id);
    bindInput(this); padKeys('play'); $('help').textContent = HELP; addEventListener('resize', () => this.resize()); this.resize();
    const old = store.get(); this.old = old?.S && old.S.stage !== 'storm' ? old : null; $('resume').hidden = !this.old; $('start').textContent = this.old ? 'Start again' : 'Begin'; $('load').textContent = '';
    $('start').onclick = () => { startAudio(); this.begin(); }; $('resume').onclick = () => { startAudio(); this.resume(); };
    let last = performance.now(), acc = 0, n = 0; const loop = (t) => { const raw = (t - last) / 1000; last = t; const dt = Math.min(raw, 0.05); if (!this.manual) { this.step(dt); this.render(dt); }
      acc += raw; if (++n === 50) { const ms = (acc / n) * 1000; acc = n = 0; if (ms > 26 && this.scale > 0.7 && document.visibilityState === 'visible') { this.scale *= 0.85; this.resize(); } } requestAnimationFrame(loop); };
    requestAnimationFrame(loop); this.ready = true;
  }
  resize() { const w = innerWidth, h = innerHeight; this.r.setPixelRatio(this.scale); this.r.setSize(w, h, false); this.print.size(Math.max(2, (w * this.scale) | 0), Math.max(2, (h * this.scale) | 0)); this.camera.aspect = w / h; this.camera.fov = h > w ? 70 : 58; this.camera.updateProjectionMatrix(); }
  onLearn(id) { import('./language.js').then(({ WORDS }) => this.ui.toast(`${WORDS[id][0]}: ${WORDS[id][2]}`, WORDS[id][1])); sfx('learn'); }

  // ---- starting, saving
  enter(mode) { this.mode = mode; $('title').hidden = true; $('hud').hidden = $('open').hidden = mode === 'battle'; $('pad').hidden = !touch || mode === 'battle'; $('sailbar').hidden = $('wind').hidden = mode !== 'sail'; padKeys(mode); this.player.group.visible = mode === 'play'; tap.clear(); keys.clear(); }
  begin() {
    this.S = newState(); this.learn = new Learner(); this.learn.onLearn = (id) => this.onLearn(id); this.setDisguise(false); this.story.stage('storm', true); this.hour = 5.1; this.stormT = 0; this.wind = { to: Math.PI + 0.1, force: 1.05 };
    Object.assign(this.ship, { x: -14, z: 548, h: Math.PI + 0.02, v: 7, sail: 2, hull: 10, dark: false }); this.yaw = Math.PI; this.pitch = 0.2; this.enter('sail');
  }
  resume() { const o = this.old; this.S = { ...newState(), ...o.S }; this.learn = new Learner(o.learn); this.learn.onLearn = (id) => this.onLearn(id); this.hour = o.hour; Object.assign(this.ship, { x: o.ship[0], z: o.ship[1], h: o.ship[2], hull: o.ship[3], v: 0, sail: 0 }); this.setDisguise(this.S.disguise); this.story.stage(this.S.stage, true); this.put(o.at[0], o.at[1]); this.enter('play'); }
  save() { if (this.S.stage === 'storm') return; const p = this.mode === 'sail' ? this.lastLand || W.PIERS.village.land : this.player, s = this.mode === 'sail' ? { ...W.PIERS.village.ship, hull: this.ship.hull } : this.ship; this.lastSave = { S: this.S, learn: this.learn.toJSON(), hour: this.hour, at: [p.x, p.z], ship: [s.x, s.z, s.h, s.hull] }; store.set(this.lastSave); }
  put(x, z, ry) { const p = this.player; p.x = x; p.z = z; p.y = 99; p.y = this.floor(x, z); if (ry !== undefined) { p.ry = ry; this.yaw = ry; } p.speed = 0; }
  setDisguise(on) { this.player.disguise = !!on && this.S.disguise; if (this.straw) this.straw.visible = this.player.disguise; }

  // ---- things that happen to you
  alarm(from) { sfx('alarm'); this.S.seenBy++; for (const k of this.guards) if (k !== from && k.state !== 'down' && k.state !== 'chase' && Math.hypot(k.x - from.x, k.z - from.z) < 17) k.tell(this.player.x, this.player.z); }
  hail(k) { this.story.hail(k); }
  hurt() { this.strength--; this.mend = 0; this.hurtFlash = 1; sfx('hit'); if (this.strength <= 0) this.captured(); }
  async captured() {
    this.freeze = true; const p = this.player, castle = p.z < -60, east = p.x > 150 && p.z < 100; this.S.downs++;
    await this.ui.shade('Taken', ['They tie your hands and argue over you until someone remembers that the lord wants the pilot alive.', castle ? 'You are walked to the castle road and kicked off it.' : 'You wake on the road with a sore head and all your words.'], 'Get up');
    this.guards.forEach((k) => { k.state = 'patrol'; k.sus = 0; [k.x, k.z] = k.route[0]; k.hailed = -99; }); this.strength = 3; this.wanted = 0; this.hour = (this.hour + 2) % 24; this.freeze = false;
    if (p.z > 150) this.put(W.PIERS.mission.land.x, W.PIERS.mission.land.z, 0); else if (east) this.put(184, -58, 1.5); else if (castle) this.put(24, -90, 1.5); else this.put(W.P.village.x, W.P.village.z + 6, 3); this.save();
  }
  boatAlarm() { sfx('alarm'); this.ui.caption('', null, 'A patrol boat has seen you. Outrun it, or give it a broadside.', 4); }
  arrows(b, d) { sfx('arrows'); if (Math.random() < lerp(0.85, 0.35, d / 62)) { this.ship.hull -= 1; this.hurtFlash = 0.6; this.puff(this.ship.x, 2.5, this.ship.z, 0.8, 0x33302c, 5); } if (this.ship.hull <= 0) this.foundered(); }
  async foundered() { if (this.sinking) return; this.sinking = true; this.freeze = true; await this.ui.shade('The Zeevalk founders', ['She fills from the bow. The fishermen of Isohama pull you out, and then, because wood is wood, they pull her out too.'], 'Breathe'); Object.assign(this.ship, { ...W.PIERS.village.ship, v: 0, sail: 0, hull: 7 }); this.patrols.forEach((b) => { b.state = 'patrol'; b.sus = 0; }); this.sinking = false; this.freeze = false; this.enter('play'); this.put(W.P.village.x, W.P.village.z + 30, 3); this.save(); }
  disturb(x, z) { this.later = { t: 14, x, z }; }
  async wait(h) { this.freeze = true; await this.ui.shade(h > 12 ? 'Night' : 'Morning', [h > 12 ? 'You wait by the fire until the lamps are lit.' : 'You sleep. The surf does most of the talking.']); this.hour = h; this.strength = 3; this.guards.forEach((k) => { if (k.state === 'down' && h < 12) { k.state = 'patrol'; k.down = 0; } }); this.freeze = false; this.save(); }
  async landfall() {
    if (this.landed) return; this.landed = true; this.freeze = true; sfx('thunder');
    await this.ui.shade('Landfall', ['The mast goes first, then the noise, then the cold. Somebody is pulling you by the hair.', 'When you can see again there is sand, and it is not moving.'], 'Open your eyes');
    this.storm = 0; this.amp = 1; this.hour = 6.6; this.wind = { to: 2.2, force: 0.85 }; Object.assign(this.ship, { ...W.PIERS.village.ship, v: 0, sail: 0, hull: 7 }); this.story.stage('ashore', true); this.put(W.P.start.x, W.P.start.z, 1.5); this.pitch = 0.1; this.enter('play'); this.landed = false; this.freeze = false; this.save(); this.ui.caption('', null, 'Isohama, on the inland coast of Japan. You have no idea that it is called that.', 6);
  }
  startBattle(intel) { this.enter('battle'); this.battle = new BattleView(intel, this.dense, (r) => this.story.ending(r)); }
  leaveBattle() { this.battle = null; $('battle').hidden = true; this.hour = 7; this.put(W.P.village.x, W.P.village.z + 26, 0); this.enter('play'); }
  puff(x, y, z, s, col, n = 1) { for (let i = 0; i < n && this.fx.length < 70; i++) this.fx.push({ x: x + (Math.random() - 0.5) * s * 2, y, z: z + (Math.random() - 0.5) * s * 2, vx: (Math.random() - 0.5) * 2, vy: 1 + Math.random() * 3, vz: (Math.random() - 0.5) * 2, t: 0, life: 0.8 + Math.random() * 0.9, s: s * (0.6 + Math.random() * 0.8), c: new THREE.Color(col) }); }

  // ---- one tick
  step(dt) {
    this.time += dt; const dl = this.look(); this.ui.tick();
    if (this.mode === 'battle') { this.battle?.look(...dl); this.battle?.update(dt, innerWidth, innerHeight); tickAudio(dt, { surf: 0, wind: 0.12, tension: 0, quiet: true }); tap.clear(); return; }
    this.env(dt); const still = this.freeze || this.ui.busy;
    if (this.mode === 'title') { const a = Math.sin(this.time * 0.04) * 0.5 + 0.75, s = this.ship; this.camera.position.set(s.x + Math.sin(a) * 38, 7, s.z + 14 + Math.cos(a) * 38); this.camera.lookAt(s.x, 5.5, s.z + 2); if (innerWidth > innerHeight) this.camera.rotateY(0.3 + clamp((1150 - innerWidth) / 1300, 0, 0.3)); else this.camera.rotateX(-0.2); s.float(this.time, 1, dt); }
    else { if (!still) { if (this.mode === 'play') this.walkStep(dt, dl); else this.seaStep(dt, dl); } else { this.player.speed = 0; this.player.pose(dt); this.ship.float(this.time, this.amp, dt); this.marks = []; } this.cam(dt); }
    for (const p of Object.values(this.people)) { const d = Math.hypot(p.x - this.camera.position.x, p.z - this.camera.position.z); if (p.x < 900) p.group.visible = d < 190; if (d < 90) { if (this.mode === 'play' && Math.hypot(p.x - this.player.x, p.z - this.player.z) < (p.folk ? 3.4 : 6)) p.face(this.player.x, this.player.z, dt, 3); p.pose(dt); } }
    if (!still) for (const k of this.guards) { const d = Math.hypot(k.x - this.camera.position.x, k.z - this.camera.position.z); k.group.visible = d < 210; if (d < 130) k.update(dt, this); }
    if (!still && this.S.stage !== 'storm') this.patrols.forEach((b) => b.update(dt, this)); this.patrols.forEach((b) => { if (b.hull > 0) b.g.visible = this.S.stage !== 'storm'; });
    this.story.tick(dt); this.effects(dt); this.hud(still); tap.clear();
    if (this.mode === 'play' && !still && (this.autosave += dt) > 15 && this.wanted <= 0 && !W.inZone(this.player.x, this.player.z)) { this.autosave = 0; this.save(); }
    const hunted = this.guards.some((k) => k.state === 'chase') || this.patrols.some((b) => b.state === 'chase');
    tickAudio(dt, { surf: this.storm ? 0.5 : clamp(0.34 - Math.max(0, height(this.camera.position.x, this.camera.position.z)) * 0.02, 0.05, 0.34), wind: 0.05 + this.storm * 0.4, tension: hunted ? 1 : 0, quiet: still && !hunted });
  }
  look() { const x = lookX, y = lookY; lookX = lookY = 0; if (this.mode !== 'battle' && !this.ui.busy) { this.yaw -= x * 0.0027; this.pitch = clamp(this.pitch + y * 0.0022, -0.55, 1.15); } this.idleLook = x || y ? 0 : this.idleLook + 0.016; return [x, y]; }
  env(dt) {
    if (this.S.stage !== 'storm' && this.mode !== 'title' && !this.ui.busy) this.hour = (this.hour + dt / 42) % 24;
    if (this.S.stage === 'storm' && this.mode === 'sail') { this.storm = 1; this.amp = 3.1; if (Math.random() < dt * 0.13) { this.flash = 1; setTimeout(() => sfx('thunder'), 500); } } else if (this.mode === 'title') { this.storm = 0; this.amp = 1; }
    this.beacon.visible = this.storm > 0; if (this.storm) this.beacon.scale.set(1.5 + Math.sin(this.time * 9) * 0.12, 1.5 + Math.sin(this.time * 13) * 0.25, 1.5);
    this.flash = damp(this.flash, 0, 5, dt); this.hurtFlash = damp(this.hurtFlash, 0, 2.5, dt);
    W.setHour(this.hour, { fog: this.scene.fog, sun: this.sun, hemi: this.hemi }, this.storm); this.night = W.env.night; this.scene.fog.near = this.storm ? 30 : 90; this.scene.fog.far = this.storm ? 330 : lerp(640, 460, this.night);
    const f = this.mode === 'sail' ? this.ship : this.mode === 'title' ? this.ship : this.player, R = this.mode === 'play' ? 42 : 64, q = R / 40; const sx = Math.round(f.x / q) * q, sz = Math.round(f.z / q) * q, sc = this.sun.shadow.camera;
    this.sun.target.position.set(sx, 0, sz); this.sun.position.set(sx, 0, sz).addScaledVector(W.env.sunDir, 130); if (sc.right !== R) { sc.left = sc.bottom = -R; sc.right = sc.top = R; sc.updateProjectionMatrix(); }
    const u = this.water.material.uniforms; u.t.value = this.time; u.amp.value = this.amp; u.night.value = this.night; u.storm.value = this.storm; u.fogc.value.copy(this.scene.fog.color); u.near.value = this.scene.fog.near; u.far.value = this.scene.fog.far; u.eye.value.copy(this.camera.position); const s = this.sky.material.uniforms; s.night.value = this.night; s.storm.value = this.storm; s.t.value = this.time; this.sky.position.set(this.camera.position.x, 0, this.camera.position.z); this.water.position.set(Math.round(this.camera.position.x / 11) * 11, 0, Math.round(this.camera.position.z / 11) * 11); W.tickWind(this.time);
    // four real lights serve whichever lamps are closest
    const on = smooth(0.25, 0.8, Math.max(this.night, 0)); if (on > 0) { if (!this.lampSort || this.time > this.lampSort) { this.lampSort = this.time + 0.5; this.closest = [...W.lamps].sort((a, b) => (a.x - f.x) ** 2 + (a.z - f.z) ** 2 - (b.x - f.x) ** 2 - (b.z - f.z) ** 2).slice(0, 4); } this.lampLights.forEach((l, i) => { const k = this.closest[i]; l.position.set(k.x, k.y + 0.4, k.z); l.intensity = on * (k.fire ? 42 : 22) * (0.92 + 0.08 * Math.sin(this.time * 11 + i * 4)); }); } else this.lampLights.forEach((l) => (l.intensity = 0));
    const p = this.print.mat.uniforms; p.t.value = this.time; p.rain.value = this.storm; p.flash.value = this.flash * 0.7; p.hurt.value = this.hurtFlash;
  }

  walkStep(dt) {
    const p = this.player, on = (...k) => k.some((c) => keys.has(c)); let mx = stick.x + (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0), my = -stick.y + (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0); const mag = Math.min(1, Math.hypot(mx, my));
    if (tap.has('KeyC')) this.crouched = !this.crouched; const run = (on('ShiftLeft', 'ShiftRight') || Math.hypot(stick.x, stick.y) > 0.94) && mag > 0.5; if (run && !touch) this.crouched = false;
    const bed = W.groundAt(p.x, p.z, p.y), swim = bed < -1.05, want = mag < 0.12 ? 0 : swim ? 2.1 : this.crouched ? 1.75 : run ? 6.3 : 3.2 * Math.max(0.45, mag); p.speed = damp(p.speed, want, 10, dt); p.crouch = damp(p.crouch, this.crouched && !swim ? 1 : 0, 12, dt); p.swim = damp(p.swim, swim ? 1 : 0, 6, dt);
    if (mag > 0.12) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), dx = s * my - c * mx, dz = c * my + s * mx; p.ry += angDiff(p.ry, Math.atan2(dx, dz)) * (1 - Math.exp(-11 * dt)); this.dirX = dx / Math.hypot(dx, dz); this.dirZ = dz / Math.hypot(dx, dz); }
    if (p.speed > 0.05 && this.dirX !== undefined) { const v = p.speed * dt, ox = p.x, oz = p.z, y0 = bed; const ok = (x, z) => { const g = W.groundAt(x, z, p.y); return g - y0 < 0.75 && !(g > y0 + 0.01 && slope(x, z) > 1.25 && g > 1.6 && Math.abs(g - height(x, z)) < 0.01); };
      const nx = p.x + this.dirX * v, nz = p.z + this.dirZ * v; if (ok(nx, nz)) { p.x = nx; p.z = nz; } else if (ok(nx, p.z)) p.x = nx; else if (ok(p.x, nz)) p.z = nz; W.resolve(p, 0.36, p.y); p.x = clamp(p.x, -400, 400); p.z = clamp(p.z, -330, 520); if (Math.hypot(p.x - ox, p.z - oz) < v * 0.2) p.speed *= 0.8; }
    const f = Math.max(W.groundAt(p.x, p.z, p.y), swim ? -1.15 + Math.sin(this.time * 1.8) * 0.06 : -1.15); p.y = f < p.y - 1.2 ? p.y - Math.min(p.y - f, 9 * dt) : damp(p.y, f, 16, dt); p.pose(dt);
    this.canBeSeen = true; const noise = noiseRadius({ speed: p.speed, crouch: p.crouch > 0.5 });
    if (noise) for (const k of this.guards) if (k.state === 'patrol' && (W.inZone(p.x, p.z) || this.wanted > 0) && Math.hypot(k.x - p.x, k.z - p.z) < noise && Math.random() < dt * 1.6) k.tell(p.x, p.z);
    if (p.speed > 2 && !swim) { this.foot = (this.foot || 0) + p.speed * dt; if (this.foot > 1.9) { this.foot = 0; sfx('step'); } }
    const chased = this.guards.some((k) => k.state === 'chase'); if (chased) this.wanted = 4; else this.wanted = Math.max(0, this.wanted - dt); if (this.strength < 3 && !chased && (this.mend += dt) > 9) { this.strength++; this.mend = 0; }
    if (tap.has('KeyH')) { if (this.S.disguise) { this.setDisguise(!p.disguise); this.ui.toast(p.disguise ? 'Straw hat on.' : 'Straw hat off.'); } }
    if (tap.has('KeyQ')) { const d = 13, x = p.x + Math.sin(this.yaw) * d, z = p.z + Math.cos(this.yaw) * d; this.balls.push({ x: p.x, y: p.y + 1.5, z: p.z, vx: Math.sin(this.yaw) * 13, vy: 4.6, vz: Math.cos(this.yaw) * 13, s: 0.09, t: 0, pebble: [x, z] }); }
    if (this.later && (this.later.t -= dt) < 0) { const k = this.guards.filter((q) => q.state === 'patrol' && !q.sitter).sort((a, b) => Math.hypot(a.x - this.later.x, a.z - this.later.z) - Math.hypot(b.x - this.later.x, b.z - this.later.z))[0]; k?.tell(this.later.x, this.later.z); this.later = null; }
    // choose the one thing E does now
    this.act = null; const back = this.guards.find((k) => k.state !== 'down' && k.state !== 'chase' && !k.sitter && Math.hypot(k.x - p.x, k.z - p.z) < 1.9 && Math.abs(angDiff(k.ry, Math.atan2(p.x - k.x, p.z - k.z))) > 1.75);
    if (back && (W.inZone(p.x, p.z) || this.wanted > 0)) this.act = ['Choke him out', () => { back.state = 'down'; back.speed = 0; sfx('choke'); this.puff(back.x, back.y + 0.3, back.z, 0.3, 0xcbb890, 4); }];
    else if (this.wanted <= 0) { this.act = this.story.actions().next().value || null; if (!this.act && ['bay', 'march', 'free'].includes(this.S.stage) && Math.hypot(this.ship.x - p.x, this.ship.z - p.z) < 14 && Math.abs(W.groundAt(p.x, p.z, p.y) - 1.5) < 0.05) this.act = ['Board the Zeevalk', () => this.board()]; }
    if (this.act && tap.has('KeyE')) this.act[1]();
  }
  board() { this.lastLand = { x: this.player.x, z: this.player.z }; this.enter('sail'); this.ship.sail = 1; this.canBeSeen = false; this.crouched = false; this.wind = { to: this.ship.h + (Math.random() - 0.5) * 3.4, force: 0.85 + Math.random() * 0.3 }; this.yaw = this.ship.h; this.ui.caption('', null, touch ? 'Set more sail to gather way. Watch the wind.' : 'W for more sail, A and D to steer. L douses the lanterns.', 5); }
  seaStep(dt) {
    const b = this.ship, on = (...k) => k.some((c) => keys.has(c)), storm = this.S.stage === 'storm'; this.canBeSeen = false; if (tap.has('KeyW') || tap.has('ArrowUp')) b.sail = Math.min(3, b.sail + 1); if (tap.has('KeyS') || tap.has('ArrowDown')) b.sail = Math.max(storm ? 1 : 0, b.sail - 1);
    const turn = clamp(stick.x + (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0), -1, 1); if (!storm) this.wind.to += Math.sin(this.time * 0.05) * 0.012 * dt; const ev = sailStep(b, { turn }, this.wind, dt, this.storm);
    for (const [x, z, hw, hd] of this.fenders ??= [...Object.values(W.PIERS).map((p) => [p.x, (p.z0 + p.z1) / 2, 6, (p.z1 - p.z0) / 2 + 7]), [W.BLACK_SHIP.x, W.BLACK_SHIP.z, 10, 29]]) { const dx = b.x - x, dz = b.z - z; if (Math.abs(dx) < hw && Math.abs(dz) < hd) { if (hw - Math.abs(dx) < hd - Math.abs(dz)) b.x = x + Math.sign(dx || 1) * hw; else b.z = z + Math.sign(dz || 1) * hd; b.v = Math.min(b.v, 2.5); } } b.float(this.time, this.amp, dt); b.sails.scale.y = damp(b.sails.scale.y, [0.12, 0.45, 0.75, 1][b.sail], 3, dt); b.sails.position.y = (1 - b.sails.scale.y) * 9.5;
    if (Math.abs(b.v) > 3 && Math.random() < dt * 9) for (const s of [-1, 1]) this.puff(b.x + Math.sin(b.h) * 8 + Math.cos(b.h) * s * 1.6, 0.3, b.z + Math.cos(b.h) * 8 - Math.sin(b.h) * s * 1.6, 0.42, 0xf0eee0);
    const v = W.PIERS.village; if (storm) { this.stormT += dt; const T = [[1.5, 'Twenty-two months out of Rotterdam. A hundred and ten men signed. Thirty are alive.'], [9, 'The lookout is shouting. There is a fire on the shore, to the north.'], [18, 'Islands ahead. Keep her off the rocks.']]; for (const [t, x] of T) if (this.stormT >= t && this.stormT - dt < t) this.ui.caption('', null, x, 6); if (Math.hypot(b.x - v.x, b.z - v.z1) < 78 || b.hull <= 0 || (ev && b.z < 130)) this.landfall(); }
    if (ev === 'crash' && b.z > (storm ? 130 : -999)) { b.hull -= storm ? 3 : 2; this.hurtFlash = 0.8; sfx('hit'); this.ui.caption('', null, 'She strikes. Timber goes somewhere below.', 3); if (!storm && b.hull <= 0) this.foundered(); }
    if (ev === 'edge') this.ui.caption('', null, 'Beyond here is only ocean, and you have had enough of it.', 3);
    if (tap.has('KeyL')) { b.dark = !b.dark; b.lantern.visible = !b.dark; this.ui.toast(b.dark ? 'Lanterns out.' : 'Lanterns lit.'); }
    b.cool -= dt; if (tap.has('Space') && b.cool <= 0 && !storm) this.broadside();
    this.act = null; if (!storm) for (const p of Object.values(W.PIERS)) if (Math.hypot(b.x - p.ship.x, b.z - p.ship.z) < 24 && Math.abs(b.v) < 7) { this.act = [`Go ashore: ${p.name}`, () => this.dock(p)]; break; }
    if (this.act && tap.has('KeyE')) this.act[1]();
  }
  dock(p) { Object.assign(this.ship, { ...p.ship, v: 0, sail: 0 }); this.ship.sails.scale.y = 1; this.ship.sails.position.y = 0; if (p === W.PIERS.village) this.ship.hull = 10; this.patrols.forEach((b) => { if (b.hull > 0) { b.state = 'patrol'; b.sus = 0; } }); this.enter('play'); this.put(p.land.x, p.land.z, p === W.PIERS.mission ? 0 : Math.PI); this.save(); }
  broadside() {
    const b = this.ship; b.cool = 3.2; const side = Math.sin(this.yaw) * -Math.cos(b.h) + Math.cos(this.yaw) * Math.sin(b.h) > 0 ? 1 : -1, nx = -Math.cos(b.h) * side, nz = Math.sin(b.h) * side; sfx('cannon');
    const t = this.patrols.filter((k) => k.hull > 0).map((k) => ({ k, d: Math.hypot(k.x - b.x, k.z - b.z) })).filter(({ k, d }) => d < 100 && ((k.x - b.x) * nx + (k.z - b.z) * nz) / d > 0.62).sort((a, c) => a.d - c.d)[0];
    for (const q of [-2.5, 0, 2.5]) { const x = b.x + Math.sin(b.h) * q + nx * 3, z = b.z + Math.cos(b.h) * q + nz * 3, fl = t ? t.d / 46 : 1.2, tx = t ? t.k.x + Math.sin(t.k.h) * t.k.v * fl : x + nx * 55, tz = t ? t.k.z + Math.cos(t.k.h) * t.k.v * fl : z + nz * 55, e = t ? 5 + t.d * 0.07 : 3; this.balls.push({ x, y: 2, z, vx: (tx - x + (Math.random() - 0.5) * e) / fl, vy: 4.9 * fl - 0.8 / fl, vz: (tz - z + (Math.random() - 0.5) * e) / fl, s: 0.24, t: 0 }); this.puff(x, 1.8, z, 0.9, 0xe9e3d2, 4); }
  }
  effects(dt) {
    const M = new THREE.Matrix4(); this.balls = this.balls.filter((o) => { o.t += dt; o.vy -= 9.8 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      if (!o.pebble) for (const k of this.patrols) if (k.hull > 0 && Math.hypot(k.x - o.x, k.z - o.z) < 5.2 && o.y < 4) { k.hull--; k.sus = 1; if (k.state !== 'chase') k.state = 'chase'; sfx('hit'); this.puff(o.x, 1.5, o.z, 1, 0x3a3029, 8); if (k.hull <= 0) this.ui.toast('She is going down.', '\u6c88'); return false; }
      const g = Math.max(height(o.x, o.z), 0); if (o.y > g) return o.t < 6; if (o.pebble) { sfx('pebble'); for (const k of this.guards) if (Math.hypot(k.x - o.x, k.z - o.z) < 15) k.tell(o.x, o.z); } else { sfx('splash'); this.puff(o.x, 0.3, o.z, 0.9, 0xf0eee0, 7); } return false; });
    for (let i = 0; i < 12; i++) { const o = this.balls[i]; this.ballMesh.setMatrixAt(i, o ? M.makeScale(o.s, o.s, o.s).setPosition(o.x, o.y, o.z) : M.makeScale(0, 0, 0)); } this.ballMesh.instanceMatrix.needsUpdate = true;
    this.fx = this.fx.filter((f) => { f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.vy -= 4 * dt; return f.t < f.life; }); for (let i = 0; i < 70; i++) { const f = this.fx[i]; if (f) { const s = f.s * Math.sin((f.t / f.life) * Math.PI); this.puffs.setMatrixAt(i, M.makeScale(s, s, s).setPosition(f.x, f.y, f.z)); this.puffs.setColorAt(i, f.c); } else this.puffs.setMatrixAt(i, M.makeScale(0, 0, 0)); } this.puffs.instanceMatrix.needsUpdate = true; if (this.puffs.instanceColor) this.puffs.instanceColor.needsUpdate = true;
    for (const l of this.leafMeshes) { l.m.visible = !this.S.leaves.includes(l.id); l.m.rotation.y = this.time * 0.8; }
  }
  cam(dt) {
    const c = this.camera, sail = this.mode === 'sail'; if (sail && this.idleLook > 1.6) this.yaw += angDiff(this.yaw, this.ship.h) * (1 - Math.exp(-0.9 * dt));
    const p = this.player, f = sail ? this.ship : p, up = sail ? 6 : lerp(1.62, 1.05, p.crouch), D = (sail ? (innerHeight > innerWidth ? 44 : 33) : innerHeight > innerWidth ? 5.6 : 4.4) * this.zoom, pt = sail ? this.pitch * 0.8 + 0.1 : this.pitch, s = Math.sin(this.yaw), k = Math.cos(this.yaw), cp = Math.cos(pt), side = sail ? 0 : 0.42;
    const tx = f.x - k * side, tz = f.z + s * side, ty = (sail ? 0 : p.y) + up; let d = D;
    if (!sail) for (let q = 0.5; q <= D; q += 0.25) { const x = tx - s * cp * q, y = ty + Math.sin(pt) * q, z = tz - k * cp * q; if (y < height(x, z) + 0.25 || W.boxes.some((b) => { const dx = x - b.x, dz = z - b.z, C = Math.cos(b.ry), S = Math.sin(b.ry); return Math.abs(dx * C - dz * S) < b.hw + 0.2 && Math.abs(dx * S + dz * C) < b.hd + 0.2 && y > b.y0 && y < b.y1 + 0.2; })) { d = Math.max(0.7, q - 0.35); break; } }
    this.camD = d < (this.camD ?? D) ? d : damp(this.camD ?? D, d, 5, dt); d = this.camD; const y = ty + Math.sin(pt) * d; c.position.set(tx - s * cp * d, sail ? Math.max(y, 2.2 + this.amp * 0.6) : y, tz - k * cp * d); c.lookAt(tx + s * cp * 6, ty - Math.sin(pt) * 6, tz + k * cp * 6); if (this.storm) c.rotation.z += Math.sin(this.time * 0.9) * 0.035;
    p.group.visible = this.mode === 'play' && d > 1.1;
  }
  hud(still) {
    if (this.mode === 'title') return; const o = this.story.objective(); if ($('taskText').textContent !== o.text) $('taskText').textContent = o.text; if ($('taskSub').textContent !== (o.sub || '')) $('taskSub').textContent = o.sub || '';
    const h = this.hour, name = h < 5 ? 'Deep night' : h < 7 ? 'Dawn' : h < 11 ? 'Morning' : h < 14 ? 'Midday' : h < 17.2 ? 'Afternoon' : h < 19.4 ? 'Dusk' : 'Night'; const t = this.storm ? 'Storm' : name; if ($('hour').textContent !== t) $('hour').textContent = t;
    const seal = this.mode === 'play' ? this.strength : -1; if (this.seal !== seal) { this.seal = seal; $('body').replaceChildren(...(seal < 0 ? [] : [0, 1, 2].map((i) => { const n = document.createElement('i'); if (i >= seal) n.className = 'off'; return n; }))); }
    const pr = !still && this.act ? (touch ? '' : 'E  ') + this.act[0] : ''; $('prompt').hidden = !pr; if ($('prompt').textContent !== pr) $('prompt').textContent = pr;
    if (this.mode === 'sail') { const b = this.ship, w = windShare(b.h, this.wind.to); $('windArrow').style.transform = `rotate(${(this.yaw - this.wind.to) * 57.3}deg)`; $('windText').textContent = w < 0.4 ? 'Against the wind' : w < 0.8 ? 'Close to the wind' : 'Good wind'; $('sailText').textContent = `Sail ${['furled', 'one third', 'two thirds', 'full'][b.sail]}, ${Math.round(Math.abs(b.v * 0.9)) === 1 ? '1 knot' : Math.round(Math.abs(b.v * 0.9)) + ' knots'}`; $('hullText').textContent = `Hull ${Math.max(0, b.hull)} of 10${b.dark ? ', lanterns out' : ''}${b.cool > 0 ? ', reloading' : ''}`; }
    const M = []; let hot = false; if (!still) {
      if (o.at) { const f = this.mode === 'sail' ? this.ship : this.player, d = Math.hypot(o.at[0] - f.x, o.at[1] - f.z); const pos = new V3(o.at[0], Math.max(0, height(o.at[0], o.at[1])) + (this.mode === 'sail' ? 9 : 3.2), o.at[1]); if (d > 5) { M.push({ kind: 'goal', pos }); M.push({ kind: 'goalText', pos, text: `${Math.round(d)} m` }); } }
      if (this.mode === 'play') for (const k of this.guards) if (k.state !== 'down' && (k.sus > 0.03 || k.state === 'chase') && Math.hypot(k.x - this.player.x, k.z - this.player.z) < 45) { M.push({ kind: 'eye', pos: new V3(k.x, k.y + 2.35, k.z), fill: k.state === 'chase' ? 1 : k.sus, hot: k.state === 'chase' }); if (k.state === 'chase') hot = true; }
      if (this.mode === 'sail') for (const b of this.patrols) if (b.hull > 0 && (b.sus > 0.03 || b.state === 'chase')) { M.push({ kind: 'eye', pos: new V3(b.x, 9.5, b.z), fill: b.state === 'chase' ? 1 : b.sus, hot: b.state === 'chase' }); if (b.state === 'chase') hot = true; }
    } this.marks = M; const hid = this.mode === 'play' && this.player.crouch > 0.5 && W.inCover(this.player.x, this.player.z); const s = still ? '' : hot ? 'Seen' : ''; $('seen').hidden = !s; $('seen').textContent = s;
    const c = $('keys').querySelector('[data-k=KeyC]'); if (c) { c.classList.toggle('on', !!this.crouched); c.textContent = hid ? 'Hidden' : 'Crouch'; }
  }
  render(dt) { this.r.info.reset(); if (this.mode === 'battle' && this.battle) { this.print.mat.uniforms.rain.value = 0; this.print.mat.uniforms.flash.value = 0; this.print.mat.uniforms.hurt.value = 0; this.print.draw(this.battle.scene, this.battle.camera); return; } this.camera.updateMatrixWorld(); this.print.draw(this.scene, this.camera); if (this.mode !== 'title') this.ui.marks(this.marks, this.camera, innerWidth, innerHeight); }
}

const game = new Game();
if (/[?&]debug/.test(location.search)) window.game = Object.assign(game, { keys, tap, W });
self.claude?.hot?.snapshot?.(() => ({ save: game.lastSave || null }));
self.claude?.hot?.ready?.((d) => { if (d?.save && !store.get()) store.set(d.save); });
game.boot().catch((e) => { console.error(e); $('load').textContent = 'The game could not start. It needs WebGL 2, which this browser or device did not provide.'; $('start').disabled = true; });
