// Ground, grass, trees and rocks: everything that grows or lies on the height field.
import * as THREE from '../vendor/three.module.min.js';
import { GRID, heights, height, slope, roadDist } from './terrain.js';
import { BOATS, P, cover, inZone, addRound, boxes } from './world.js';
import { Mesher, MAT, solid, tint } from './mesher.js';
import { TEX, noiseGLSL, bumpGLSL, touch } from './gfx.js';
import { clamp, smooth, rng, fbm } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const wind = { t: { value: 0 }, k: { value: 1 }, who: { value: V(0, -99, 0) } };

// ---------------------------------------------------------------- maps: what lies where, 2 m to a cell
const Q = GRID.size / 2, maps = {};
function survey(shade) {
  const A = new Uint8Array(Q * Q * 4), B = new Uint8Array(Q * Q * 4), v = P.village, k = P.castle, m = P.mission;
  for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) {
    const x = GRID.x0 + (i + 0.5) * 2, z = GRID.z0 + (j + 0.5) * 2, h = height(x, z), o = (j * Q + i) * 4; if (h < -3) { A[o + 2] = 255; continue; }
    const n = fbm(x * 0.02 + 3, z * 0.02, 3), s = slope(x, z), r = h > 1 && h < 24 ? roadDist(x, z) : 99, n2 = fbm(x * 0.09, z * 0.09 + 5, 2);
    const wood = smooth(0.56, 0.42, n) * smooth(2.4, 5, h);
    let sand = smooth(2.15, 1.45, h + (n2 - 0.5) * 0.7), rock = smooth(0.62, 0.95, s + (n2 - 0.5) * 0.3) * (1 - sand * 0.7), path = smooth(3.3, 1.5, r + (n2 - 0.5) * 2.2) * 0.95, litter = wood * 0.7;
    path = Math.max(path, 0.85 * smooth(25, 13, Math.hypot(x - v.x, z - v.z) + (n2 - 0.5) * 16)); path = Math.max(path, 0.75 * smooth(26, 14, Math.hypot(x - 204, z - 312) + (n2 - 0.5) * 14), 0.8 * smooth(15, 8, Math.hypot(x - P.camp.x, z - P.camp.z) + (n2 - 0.5) * 8), 0.7 * smooth(9, 4, Math.hypot(x - P.sakuma.x, z - P.sakuma.z) + (n2 - 0.5) * 5));
    for (const b of BOATS) path = Math.max(path, smooth(5, 2.6, Math.hypot(x - b[0], z - b[1]))); // bare where boats are hauled up
    let court = 0; if (Math.abs(x - k.x) < 40 && Math.abs(z - k.z) < 36) { court = 0.9; path = 0.55; sand = 0.45; litter = 0; }
    const sh = shade[j * Q + i]; litter = Math.max(litter, Math.min(1, sh * 1.3)) * (1 - sand); rock *= 1 - path;
    A[o] = clamp(litter * (1 - path)) * 255; A[o + 1] = clamp(rock) * 255; A[o + 2] = clamp(sand) * 255; A[o + 3] = clamp(path) * 255;
    const grass = clamp(smooth(1.75, 2.5, h) * (1 - rock * 1.3) * (1 - path * 1.35) * (1 - sand) * (1 - smooth(0.25, 0.8, sh) * 0.75) * (court ? 0 : 1));
    B[o] = grass * 255; B[o + 1] = smooth(0.4, 0.64, n + (n2 - 0.5) * 0.25) * 255; B[o + 2] = (1 - Math.min(0.62, sh * 0.62)) * 255; B[o + 3] = clamp(0.35 + n2 * 0.75 - path * 0.6 - sand * 0.4) * 255;
  }
  const tex = (d) => { const t = new THREE.DataTexture(d, Q, Q); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }; maps.A = { value: tex(A) }; maps.B = { value: tex(B) };
}
const cellGLSL = `uniform sampler2D mapA,mapB;vec2 cell(vec2 p){return (p-vec2(${GRID.x0}.,${GRID.z0}.))/${GRID.size}.;}`;
const turfGLSL = `vec3 turf(vec2 p,float dry){float n=fb(p*.035);vec3 g=mix(vec3(.105,.155,.035),vec3(.20,.215,.055),n);g=mix(g,vec3(.40,.285,.095),smoothstep(.25,.95,dry+(n-.5)*.5)*.85);return g*(.78+.44*ns(p*.21+4.));}`;

export function makeGround() {
  const g = new THREE.PlaneGeometry(GRID.size, GRID.size, GRID.n, GRID.n); g.rotateX(-Math.PI / 2); g.translate(GRID.x0 + GRID.size / 2, 0, GRID.z0 + GRID.size / 2);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, heights[i]); g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { gC: { value: TEX.groundC }, gN: { value: TEX.groundN }, mapA: maps.A, mapB: maps.B });
    s.vertexShader = 'varying vec3 vWp,vWn;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;vWn=normal;');
    s.fragmentShader = `uniform highp sampler2DArray gC,gN;varying vec3 vWp,vWn;${cellGLSL}${noiseGLSL}${bumpGLSL}${turfGLSL}vec3 gn;vec2 gu;float wetness;\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p=vWp.xz,q=cell(p);vec4 A=texture2D(mapA,q),B=texture2D(mapB,q);float dist=length(cameraPosition-vWp);float W[5];W[1]=A.r;W[2]=A.g;W[3]=A.b;W[4]=A.a;W[0]=max(0.,1.-W[1]-W[2]-W[3]-W[4]);
        vec3 col=vec3(0.),nn=vec3(0.);float tot=0.,best=0.;vec2 rockP=abs(vWn.x)>abs(vWn.z)?vWp.zy:vWp.xy;rockP=mix(p,rockP,step(vWn.y,.72));gu=p*.31;
        vec4 H=vec4(0.);for(int i=0;i<5;i++)best=max(best,W[i]);
        for(int i=0;i<5;i++){if(W[i]<.02)continue;float L=float(i);vec2 a=(i==2?rockP*.16:i==3?p*.22:p*.31),b=a.yx*.213+.37;vec3 c=texture(gC,vec3(a,L)).rgb,n=texture(gN,vec3(a,L)).rgb;vec3 c2=texture(gC,vec3(b,L)).rgb;float far=smoothstep(8.,70.,dist);c=mix(c,c2,.35+.45*far);
          if(i==0){float l=dot(c,vec3(.3,.59,.11))/.05;c=turf(p,B.g)*mix(clamp(l,.35,1.7),1.,.35);}
          if(i==4)c=mix(c,vec3(dot(c,vec3(.33))),.72)*vec3(1.16,1.02,.82);if(i==1)c=mix(c,vec3(dot(c,vec3(.33))),.5)*.85;if(i==2)c*=.95;
          float w=max(0.,W[i]+n.b*.5-best+.18)*step(.02,W[i])*W[i];col+=c*w;nn+=(n*2.-1.)*w*mix(1.,.35,far);tot+=w;}
        col/=max(tot,1e-4);nn/=max(tot,1e-4);wetness=smoothstep(1.05,.1,vWp.y)*A.b;col*=mix(1.,.5,wetness);col*=.86+.28*fb(p*.055+3.);col*=mix(B.b,1.,smoothstep(120.,320.,dist)*.4);
        gn=nn;diffuseColor.rgb=col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.96,.38,wetness);')
      .replace('#include <normal_fragment_maps>', 'normal=bump(normal,-vViewPosition,gu,gn.xy*1.25);');
  };
  const me = new THREE.Mesh(g, m); me.receiveShadow = true; me.castShadow = false; return me;
}

// ---------------------------------------------------------------- grass: a square of blades that travels with the camera
export function makeGrass() {
  const N = touch ? 74 : 150, R = touch ? 21 : 32, blades = touch ? 5 : 7, pos = [], side = [], r = rng(77);
  for (let b = 0; b < blades; b++) { const a = r() * 6.28, d = Math.sqrt(r()) * 0.34, ox = Math.cos(a) * d, oz = Math.sin(a) * d, f = r() * 6.28, h = 0.6 + r() * 0.65, seg = 3; for (let i = 0; i < seg; i++) { const y0 = i / seg, y1 = (i + 1) / seg, w0 = 1 - y0 * y0, w1 = 1 - y1 * y1; const q = (s, y, w) => { pos.push(ox, y, oz); side.push(s * w, f, h, r.k); }; r.k = b / blades; q(-1, y0, w0); q(1, y0, w0); q(1, y1, w1); if (i < seg - 1) { q(-1, y0, w0); q(1, y1, w1); q(-1, y1, w1); } } }
  const g = new THREE.InstancedBufferGeometry(), at = []; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('blade', new THREE.Float32BufferAttribute(side, 4));
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) at.push([((i + r()) / N) * 2 * R, ((j + r()) / N) * 2 * R, r(), r()]); for (let i = at.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [at[i], at[j]] = [at[j], at[i]]; } // shuffled, so drawing fewer thins it evenly
  g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at.flat()), 4)); g.instanceCount = N * N;
  const n = GRID.n + 1, hm = new THREE.DataTexture(heights, n, n, THREE.RedFormat, THREE.FloatType); hm.needsUpdate = true;
  const U = { hm: { value: hm }, mapA: maps.A, mapB: maps.B, wt: wind.t, wk: wind.k, who: wind.who, mid: { value: new THREE.Vector2() } };
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75, metalness: 0 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = `attribute vec4 blade,at;uniform highp sampler2D hm;uniform float wt,wk;uniform vec3 who;uniform vec2 mid;varying vec3 vTint;varying float vUp;${cellGLSL}${noiseGLSL}${turfGLSL}
      float gh(vec2 p){vec2 g=(p-vec2(${GRID.x0}.,${GRID.z0}.))/${GRID.size / GRID.n}.;g=clamp(g,vec2(0.),vec2(${GRID.n}.-.001));ivec2 i=ivec2(g);vec2 f=g-vec2(i);float a=texelFetch(hm,i,0).r,b=texelFetch(hm,i+ivec2(1,0),0).r,c=texelFetch(hm,i+ivec2(0,1),0).r,d=texelFetch(hm,i+ivec2(1,1),0).r;return f.x+f.y<=1.?a+(b-a)*f.x+(c-a)*f.y:d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y);}\n` + s.vertexShader
      .replace('#include <beginnormal_vertex>', `vec2 o=at.xy+${(2 * R).toFixed(1)}*floor((mid-at.xy)/${(2 * R).toFixed(1)}+.5);vec4 M=texture2D(mapB,cell(o));float d0=length(o-mid)/${R.toFixed(1)};float dens=M.r*step(at.z*.96+.02,M.r+.12);
        float fade=1.-smoothstep(.72,1.,max(abs(o.x-mid.x),abs(o.y-mid.y))/${R.toFixed(1)});float camd=length(o-cameraPosition.xz);float hgt=(.17+.46*M.a*M.a+.12*at.w)*dens*fade*blade.z*mix(.35,1.,smoothstep(.8,3.2,camd));
        float yy=position.y;vec2 root=o+position.xz*1.35;float gy=gh(root);vec2 dir=vec2(cos(blade.y+at.w*6.28),sin(blade.y+at.w*6.28));
        float gust=ns(o*.07-vec2(wt*.55,wt*.3)*wk);vec2 lean=dir*.42*yy*yy*hgt+vec2(.8,.42)*(gust*.75-.12+.07*sin(wt*5.+o.x*2.+o.y))*yy*yy*hgt*wk;vec2 away=root-who.xz;float pd=length(away);lean+=away/max(pd,.05)*smoothstep(.85,.15,pd)*step(abs(who.y-gy),1.2)*yy*hgt*1.4;
        vec3 sideV=vec3(-dir.y,0.,dir.x);vec3 G=normalize(vec3(gh(o-vec2(1.,0.))-gh(o+vec2(1.,0.)),2.,gh(o-vec2(0.,1.))-gh(o+vec2(0.,1.))));vec3 objectNormal=normalize(G*1.3+vec3(dir.x,.2,dir.y)*.42*(.4+yy));
        vTint=turf(o,M.g)*(.72+.6*blade.w)*vec3(1.12,1.08,1.);vTint=mix(vTint,vec3(.52,.40,.17),step(.86,at.w)*.55*yy);vUp=yy;`)
      .replace('#include <begin_vertex>', `vec3 transformed=vec3(root.x+lean.x,gy-.03+yy*hgt*(1.-.28*dot(lean,lean)/max(hgt*hgt,.001)),root.y+lean.y)+sideV*blade.x*(.011+.010*blade.z+.0007*camd)*step(.01,hgt);`);
    s.fragmentShader = 'varying vec3 vTint;varying float vUp;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=vTint*mix(.34,1.45,vUp);')
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n#if NUM_DIR_LIGHTS>0\nfloat thru=pow(max(dot(-normalize(vViewPosition),directionalLights[0].direction),0.),3.);reflectedLight.directDiffuse+=diffuseColor.rgb*directLight.color*thru*.55*vUp;\n#endif`);
  };
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; m.layers.set(1); m.thin = (k) => { g.instanceCount = Math.round(N * N * k); };
  m.follow = (cam) => { const f = cam.getWorldDirection(V(0, 0, 0)), l = Math.hypot(f.x, f.z) || 1, k = R * 0.72; U.mid.value.set(cam.position.x + (f.x / l) * k, cam.position.z + (f.z / l) * k); };
  return m;
}

// ---------------------------------------------------------------- plants
class Plant { // solid parts and leaf cards in one buffer; layer -1 is untextured
  constructor(seed) { this.p = []; this.n = []; this.u = []; this.l = []; this.c = []; this.w = []; this.r = rng(seed); }
  v(p, n, u, v, l, c, w) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); this.l.push(l); this.c.push(c[0], c[1], c[2]); this.w.push(w); }
  limb(pts, rad, seg, col, w = 0.05) {
    const R = pts.map((p, i) => { const f = V().subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize(), a = V().crossVectors(Math.abs(f.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0), f).normalize(), b = V().crossVectors(f, a); return Array.from({ length: seg + 1 }, (_, k) => { const t = (k / seg) * 6.2832, n = V().addScaledVector(a, Math.cos(t)).addScaledVector(b, Math.sin(t)); return [V().copy(p).addScaledVector(n, rad[i]), n]; }); });
    let y = 0; for (let i = 0; i < pts.length - 1; i++) { const L = pts[i].distanceTo(pts[i + 1]) * 0.55; for (let k = 0; k < seg; k++) { const q = (a, b) => { const [p, n] = R[i + a][k + b]; this.v(p, n, ((k + b) / seg) * Math.max(1, Math.round(rad[0] * 4)), y + a * L, 8, col, w * p.y); }; q(0, 0); q(0, 1); q(1, 1); q(0, 0); q(1, 1); q(1, 0); } y += L; }
  }
  card(c, x, y, w, h, l, col, heart, k = 0.75, uv = [0, 0, 1, 1], sw = 0.12) { // x, y: card axes; heart: centre the light wraps round
    const N = V().crossVectors(x, y).normalize(), q = (a, b) => { const p = V().copy(c).addScaledVector(x, a * w * 0.5).addScaledVector(y, b * h * 0.5), o = V().subVectors(p, heart).normalize().multiplyScalar(k).addScaledVector(N, (N.dot(V().subVectors(c, heart)) < 0 ? -1 : 1) * (1 - k)); o.y += 0.22; o.normalize(); this.v(p, o, a < 0 ? uv[0] : uv[2], b < 0 ? uv[1] : uv[3], l, col, sw * (0.6 + 0.4 * (b + 1)) + p.y * 0.012); };
    q(-1, -1); q(1, -1); q(1, 1); q(-1, -1); q(1, 1); q(-1, 1);
  }
  spin(tilt = 1) { const r = this.r, a = r() * 6.28, y = V(Math.cos(a), 0, Math.sin(a)), n = V((r() - 0.5) * tilt, 1, (r() - 0.5) * tilt).normalize(), x = V().crossVectors(y, n).normalize(); return [x, V().crossVectors(n, x)]; }
  geometry() { const g = new THREE.BufferGeometry(), f = (k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); f('position', this.p, 3); f('normal', this.n, 3); f('uv', this.u, 2); f('layer', this.l, 1); f('color', this.c, 3); f('bend', this.w, 1); return g; }
}
const curve = (pts) => { const c = new THREE.CatmullRomCurve3(pts); return (n) => Array.from({ length: n + 1 }, (_, i) => c.getPoint(i / n)); };
const taper = (n, a, b) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * Math.pow(i / n, 0.8));
function pine(seed, lod) { // shore pine: a bent red trunk holding flat clouds of needles
  const t = new Plant(seed), r = t.r, lx = (r() - 0.5) * 3.4, lz = (r() - 0.5) * 2.4, H = 7.5, tr = curve([V(0, -0.5, 0), V(lx * 0.25, 1.6, lz * 0.1), V(lx * 0.95, 3.6, lz * 0.7), V(lx * 0.75, 5.4, lz * 1.1), V(lx * 1.15, H, lz)]); const n = lod ? 4 : 10, pts = tr(n); t.limb(pts, taper(n, 0.31, 0.07), lod ? 5 : 8, [0.62, 0.42, 0.33], 0.02);
  const pads = 9; for (let i = 0; i < pads; i++) {
    const f = 0.42 + (i / (pads - 1)) * 0.58, b = tr(20)[Math.round(f * 20)], a = i * 2.4 + r(), L = (1 - f) * 3.1 + 0.55, e = V(b.x + Math.cos(a) * L, b.y + 0.25 + r() * 0.5, b.z + Math.sin(a) * L); if (i === pads - 1) e.set(b.x, b.y + 0.2, b.z);
    if (!lod && i < pads - 1) t.limb(curve([b, V((b.x + e.x) / 2, (b.y + e.y) / 2 - 0.2, (b.z + e.z) / 2), e])(4), taper(4, 0.09, 0.03), 5, [0.6, 0.42, 0.33], 0.02);
    const W = 1.25 + (1 - f) * 1.15, heart = V(e.x, e.y - 0.9, e.z), m = lod ? 4 : 13; for (let k = 0; k < m; k++) { const q = r() * 6.28, d = Math.sqrt(r()) * W * 0.8, c = V(e.x + Math.cos(q) * d, e.y + (1 - (d / W) ** 2) * 0.42 + (r() - 0.5) * 0.2, e.z + Math.sin(q) * d), [x, y] = t.spin(1.1), s = (lod ? 2.5 : 1.6) * (0.85 + r() * 0.35), sh = 0.72 + 0.45 * ((c.y - e.y) / 0.6 + 0.3); t.card(c, x, y, s, s, 0, [0.95 * sh, 1.02 * sh, 0.9 * sh], heart, 0.8); }
  } return t.geometry();
}
function cedar(seed, lod) {
  const t = new Plant(seed), r = t.r, H = 14; t.limb([V(0, -0.5, 0), V(0.05, H * 0.5, 0), V(0, H * 0.97, 0)], [0.42, 0.24, 0.04], lod ? 5 : 8, [0.62, 0.44, 0.36], 0.006);
  const rings = lod ? 7 : 15; for (let i = 0; i < rings; i++) { const f = i / (rings - 1), y = 2.3 + f * (H - 2.6), W = (2.7 * Math.pow(1 - f, 0.8) + 0.35) * (0.9 + r() * 0.2), m = lod ? 4 : Math.round(6 - f * 2); for (let k = 0; k < m; k++) { const a = (k / m) * 6.28 + i * 1.1 + r() * 0.5, o = V(Math.cos(a), 0, Math.sin(a)), dn = V(o.x * 0.72, -0.62 - r() * 0.2, o.z * 0.72).normalize(), x = V(-o.z, (r() - 0.5) * 0.3, o.x).normalize(), L = W * 1.3; t.card(V(o.x * W * 0.42, y - W * 0.08, o.z * W * 0.42), x, dn.negate(), W * 1.35 + 0.4, L + 0.5, 1, [0.8 + f * 0.35, 0.86 + f * 0.32, 0.78 + f * 0.2], V(0, y - 1.2, 0), 0.75, [0, 0, 1, 1], 0.06); } }
  const top = V(0, H - 0.3, 0); for (const a of [0, 1.57]) t.card(top, V(Math.cos(a), 0, Math.sin(a)), V(0, 1, 0), 1.3, 2, 1, [1.1, 1.15, 0.95], V(0, H - 1.5, 0)); return t.geometry();
}
function crown(seed, lod, { H, R, sy, layer, tone, trunk, cards, size, fork = 5, base = 0.42 }) { // maples, evergreen oaks, ginkgo
  const t = new Plant(seed), r = t.r, top = V((r() - 0.5) * 0.6, H * base, (r() - 0.5) * 0.6), C = V(top.x, H * base + R * sy * 0.75, top.z); t.limb(curve([V(0, -0.5, 0), V((r() - 0.5) * 0.4, H * base * 0.5, 0), top])(lod ? 2 : 5), taper(lod ? 2 : 5, 0.26, 0.17), lod ? 5 : 8, trunk, 0.01);
  if (!lod) for (let i = 0; i < fork; i++) { const a = (i / fork) * 6.28 + r(), e = V(C.x + Math.cos(a) * R * 0.72, C.y + (r() - 0.35) * R * sy * 0.8, C.z + Math.sin(a) * R * 0.72); t.limb(curve([top, V((top.x + e.x) / 2, (top.y + e.y) / 2 + 0.35, (top.z + e.z) / 2), e])(4), taper(4, 0.13, 0.03), 5, trunk, 0.015); }
  const heart = V(C.x, C.y - R * sy * 0.35, C.z), m = lod ? cards * 0.22 : cards, s0 = lod ? size * 1.75 : size; for (let k = 0; k < m; k++) { const a = r() * 6.28, u = r() * 1.75 - 0.75, q = Math.sqrt(Math.max(0, 1 - Math.min(1, u * u))), d = 0.55 + 0.45 * Math.sqrt(r()), lump = 0.82 + 0.25 * Math.sin(a * 3 + seed) * Math.cos(u * 4), c = V(C.x + Math.cos(a) * q * R * d * lump, C.y + Math.max(u, -0.72) * R * sy * d * lump, C.z + Math.sin(a) * q * R * d * lump); const [x, y] = t.spin(2.4), sh = 0.6 + 0.55 * smooth(-0.8, 0.9, (c.y - C.y) / (R * sy)) * (0.65 + 0.35 * d), v = 0.9 + r() * 0.2, s = s0 * (0.8 + r() * 0.4); t.card(c, x, y, s, s, layer, tone.map((n) => n * sh * v), heart, 0.85); }
  return t.geometry();
}
function bamboo(seed, lod) {
  const t = new Plant(seed), r = t.r, n = lod ? 4 : 7; for (let i = 0; i < n; i++) { const x = (r() - 0.5) * 1.7, z = (r() - 0.5) * 1.7, H = 7 + r() * 3.5, a = r() * 6.28, L = 0.8 + r() * 1.4, c = curve([V(x, -0.3, z), V(x + Math.cos(a) * L * 0.12, H * 0.5, z + Math.sin(a) * L * 0.12), V(x + Math.cos(a) * L, H, z + Math.sin(a) * L)]), g = 0.85 + r() * 0.3; const m = lod ? 3 : 6; const o = t.l.length; t.limb(c(m), taper(m, 0.055, 0.018), lod ? 3 : 6, [0.27 * g, 0.33 * g, 0.12 * g], 0.05); for (let q = o; q < t.l.length; q++) t.l[q] = -1;
    const P0 = c(20), k = lod ? 4 : 11; for (let j = 0; j < k; j++) { const f = 0.42 + 0.58 * (j / k) + r() * 0.03, p = P0[Math.min(20, Math.round(f * 20))], b = r() * 6.28, d = 0.35 + r() * 0.4, [x2, y2] = t.spin(1.6), s = (lod ? 2 : 1.35) * (0.8 + r() * 0.4), sh = 0.7 + f * 0.45; t.card(V(p.x + Math.cos(b) * d, p.y - 0.1, p.z + Math.sin(b) * d), x2, y2, s, s, 5, [sh, sh, sh * 0.95], V(x, H * 0.6, z), 0.6, [0, 0, 1, 1], 0.3); } }
  return t.geometry();
}
function pampas() { // tall silver grass: long arching blades under feathered heads
  const t = new Plant(31), r = t.r; for (let i = 0; i < 30; i++) { const a = r() * 6.28, f = V(Math.cos(a), 0, Math.sin(a)), s = V(-f.z, 0, f.x), H = 0.9 + r() * 0.6, L = 0.35 + r() * 0.65, b = V(f.x * r() * 0.25, 0, f.z * r() * 0.25), w = 0.007 + r() * 0.006, n = 4, tone = 0.8 + r() * 0.45, q = (k) => { const u = k / n; return V(b.x + f.x * L * u * u, H * (u * 1.25 - 0.32 * u * u * u), b.z + f.z * L * u * u); }; for (let k = 0; k < n; k++) { const A = q(k), B = q(k + 1), wa = w * (1 - (k / n) ** 3), wb = w * (1 - ((k + 1) / n) ** 3), N = V(f.x * 0.5, 1, f.z * 0.5).normalize(), g0 = k / n, g1 = (k + 1) / n, c = (g) => [tone * (0.13 + 0.24 * g), tone * (0.145 + 0.17 * g), tone * (0.045 + 0.05 * g)], P2 = (p, s2, wd) => V().copy(p).addScaledVector(s, s2 * wd); const e = (p, s2, wd, g) => t.v(P2(p, s2, wd), N, 0, 0, -1, c(g), p.y * p.y * 0.12); e(A, -1, wa, g0); e(A, 1, wa, g0); e(B, 1, wb, g1); e(A, -1, wa, g0); e(B, 1, wb, g1); e(B, -1, wb, g1); } }
  for (let i = 0; i < 7; i++) { const a = r() * 6.28, d = 0.08 + r() * 0.42, x = Math.cos(a) * d, z = Math.sin(a) * d, H = 1.15 + r() * 0.45, o = t.l.length; t.limb([V(x * 0.4, 0, z * 0.4), V(x, H, z)], [0.008, 0.005], 3, [0.42, 0.36, 0.18], 0.13); for (let q = o; q < t.l.length; q++) t.l[q] = -1; const b = r() * 6.28; for (const e of [0, 1.3]) t.card(V(x + 0.04, H + 0.17, z), V(Math.cos(b + e), 0, Math.sin(b + e)), V(0.2 + Math.cos(a) * 0.25, 1, 0.08 + Math.sin(a) * 0.25).normalize(), 0.2, 0.46, 6, [0.86, 0.78, 0.66], V(x, H - 0.6, z), 0.5, [0.1, 0, 0.9, 1], 0.36); }
  return t.geometry();
}
function lily() { const t = new Plant(8), r = t.r; for (let i = 0; i < 5; i++) { const a = r() * 6.28, d = 0.1 + r() * 0.26, x = Math.cos(a) * d, z = Math.sin(a) * d, s = 0.4 + r() * 0.1, b = r() * 3; for (const e of [0, 1.57]) t.card(V(x, s * 0.5, z), V(Math.cos(b + e), 0, Math.sin(b + e)), V(0, 1, 0), s, s, 7, [1.1, 1, 1], V(x, -0.4, z), 0.6, [0, 0, 1, 1], 0.05); } return t.geometry(); }

function leafy(opt = {}) {
  const swing = `vec3 io=vec3(0.);\n#ifdef USE_INSTANCING\nio=instanceMatrix[3].xyz;\n#endif\nfloat gu=ns(io.xz*.05-vec2(wt*.4,wt*.25))*1.3+.25;transformed.x+=(sin(wt*1.5+io.x*.4+position.y*.7+position.z)*.35+gu*.6)*bend*wk;transformed.z+=(sin(wt*1.9+io.z*.5+position.x*1.3)*.3+gu*.25)*bend*wk;transformed.y+=sin(wt*3.1+position.x*3.+position.z*2.)*.04*bend*wk;${opt.crouch ? 'transformed.y*=mix(.3,1.,smoothstep(1.,3.2,length(cameraPosition.xz-io.xz)));' : ''}`;
  const patch = (m, depth) => { m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { leaf: { value: TEX.leaf }, wt: wind.t, wk: wind.k });
    s.vertexShader = `attribute float layer,bend;uniform float wt,wk;varying vec2 vT;varying float vL;${noiseGLSL}\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvT=uv;vL=layer;${swing}`);
    s.fragmentShader = `uniform highp sampler2DArray leaf;varying vec2 vT;varying float vL;\n` + s.fragmentShader.replace(depth ? '#include <map_fragment>' : '#include <color_fragment>', depth ? 'if(vL>-.5&&texture(leaf,vec3(vT,floor(vL+.5))).a<.42)discard;' : `#include <color_fragment>\nif(vL>-.5){vec4 k=texture(leaf,vec3(vT,floor(vL+.5)));if(vL>7.5){diffuseColor.rgb*=k.rgb*1.5;}else{vec2 q=vT*512.;vec2 dx=dFdx(q),dy=dFdy(q);float lod=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy))));k.a*=1.+lod*.28;diffuseColor.rgb*=k.rgb;diffuseColor.a=clamp((k.a-.42)/max(fwidth(k.a),.0001)+.5,0.,1.);if(diffuseColor.a<.08)discard;}}`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n#if NUM_DIR_LIGHTS>0\nif(vL<7.5){vec3 Ld=directionalLights[0].direction;float thru=pow(max(dot(-normalize(vViewPosition),Ld),0.),4.)*.75+max(-dot(normal,Ld),0.)*.32;reflectedLight.directDiffuse+=diffuseColor.rgb*directLight.color*thru*.62;}\n#endif`);
  }; m.customProgramCacheKey = () => 'leafy' + depth + !!opt.crouch; return m; };
  return [patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8, metalness: 0, alphaToCoverage: true }), false), patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), true)];
}

// ---------------------------------------------------------------- planting
export const woods = []; // {near, far, x, z}: swapped by distance
function planted(near, far, list, mats, scene, { tile = 130, shadow = true, layer = 0, reach = 1e9, solidMat } = {}) {
  const tiles = new Map(); for (const o of list) { const k = Math.floor((o.x + 600) / tile) * 100 + Math.floor((o.z + 600) / tile); tiles.has(k) ? tiles.get(k).push(o) : tiles.set(k, [o]); }
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  for (const l of tiles.values()) { const mk = (geo) => { const im = new THREE.InstancedMesh(geo, solidMat || mats[0], l.length); l.forEach((o, i) => { im.setMatrixAt(i, M.compose(V(o.x, o.y, o.z), q.setFromEuler(e.set(o.rx || 0, o.a, o.rz || 0)), V(o.s, o.s * (o.k || 1), o.s))); const v = o.v || 1, h = o.h || 0; im.setColorAt(i, c.setRGB(v * (1 + h), v, v * (1 - Math.abs(h)))); }); im.castShadow = shadow; im.receiveShadow = true; if (!solidMat) im.customDepthMaterial = mats[1]; im.computeBoundingSphere(); im.layers.set(layer); scene.add(im); return im; };
    const x = l.reduce((s, o) => s + o.x, 0) / l.length, z = l.reduce((s, o) => s + o.z, 0) / l.length; woods.push({ near: mk(near), far: far ? mk(far) : null, x, z, r: tile * 0.6, reach }); }
}
export function sortWoods(cam, k = 1) { for (const w of woods) { const d = Math.max(0, Math.hypot(w.x - cam.x, w.z - cam.z) - w.r); const n = d < (w.far ? 48 * k : w.reach); w.near.visible = n; if (w.far) w.far.visible = !n; } }

// Trees seen only from far away, for the battlefield.
export function stand(scene, spots) {
  const L = leafy(), warm = [1.15, 0.98, 0.9], K = { cedar: cedar(20, true), pine: pine(27, true), oak: crown(20, true, { H: 9, R: 3.1, sy: 0.85, layer: 3, tone: warm, trunk: [0.5, 0.45, 0.4], cards: 130, size: 1.9 }), maple: crown(21, true, { H: 7, R: 2.7, sy: 0.72, layer: 2, tone: [0.5, 0.56, 0.5], trunk: [0.55, 0.47, 0.42], cards: 120, size: 1.7 }) };
  for (const k in K) { const l = spots.filter((s) => s.kind === k); if (l.length) planted(K[k], null, l, L, scene, { tile: 220, shadow: false }); }
}
export function plantAll(scene, dense = 1) {
  const r = rng(42), kinds = { pine: [[], [], []], cedar: [[], []], maple: [[], []], oak: [[], []], gold: [[]], bamboo: [[], []] }, rocks = [[], [], []], shade = new Float32Array(Q * Q), at = (x, z) => ((z - GRID.z0) >> 1) * Q + ((x - GRID.x0) >> 1);
  const cast = (x, z, R) => { const n = Math.ceil(R / 2); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const d = Math.hypot(i, j) * 2; if (d < R) { const k = at(x + i * 2, z + j * 2); if (k >= 0 && k < shade.length) shade[k] = Math.min(1.4, shade[k] + 0.75 * (1 - (d / R) ** 2)); } } };
  const free = (x, z, pad) => { if (roadDist(x, z) < 4 + pad || cover.some((c) => (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r)) return false; for (const k in P) { const p = P[k]; if (p.r && Math.hypot(x - p.x, z - p.z) < p.r * (k === 'castle' ? 0.98 : k === 'mission' ? 0.85 : 0.94) + pad) return false; } return Math.hypot(x - P.start.x, z - P.start.z) > 9; };
  const put = (kind, x, z, s, tone = 1) => { const v = kinds[kind], y = height(x, z); v[(r() * v.length) | 0].push({ x, z, y: y - 0.12, a: r() * 6.28, s, k: 0.92 + r() * 0.2, v: tone * (0.86 + r() * 0.28), h: (r() - 0.5) * 0.18 }); addRound({ x, z, r: kind === 'bamboo' ? 0.9 : 0.42 * s }); cast(x, z, (kind === 'cedar' ? 4 : kind === 'bamboo' ? 4.4 : 5.4) * s); };
  for (let i = 0; i < 9000 * (0.55 + 0.45 * dense); i++) {
    const x = -510 + r() * 1020, z = -400 + r() * 880, h = height(x, z); if (h < 2.1 || h > 62 || slope(x, z) > 0.85) continue;
    const n = fbm(x * 0.02 + 3, z * 0.02, 3), wood = smooth(0.56, 0.4, n); if (r() > 0.1 + wood * 0.75 || !free(x, z, 0)) continue; const t = r(), g = fbm(x * 0.011 + 60, z * 0.011, 2);
    put(h < 8 && t < 0.7 ? 'pine' : g > 0.56 && h < 34 ? (t < 0.6 ? 'maple' : 'oak') : t < 0.12 ? 'maple' : t < 0.3 ? 'oak' : h > 20 || t < 0.75 ? 'cedar' : 'pine', x, z, 0.8 + r() * 0.55);
  }
  for (const [x, z, k] of [[46, -188], [100, -140], [36, -140], [94, -190], [-146, -52], [-113, -58], [160, 330], [200, 330], [-232, -114, 'gold'], [-212, -113], [-240, -98]]) put(k || 'maple', x, z, 1.15);
  for (const [cx, cz, R, n] of [[-204, -96, 11, 46], [-88, -86, 9, 34], [150, -100, 13, 50], [148, 318, 8, 24]]) for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * R, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (height(x, z) > 2.2 && free(x, z, -1.4)) put('bamboo', x, z, 0.85 + r() * 0.3); }
  for (let i = 0; i < 420; i++) { const x = -500 + r() * 1000, z = -300 + r() * 820, h = height(x, z), s1 = slope(x, z); const shore = h > -1.4 && h < 1.5 && roadDist(x, z) > 6 && Math.abs(x + 130) > 40, hill = h > 3 && s1 > 0.55 && free(x, z, 0); if (!shore && !hill) continue; if (Math.hypot(x - P.start.x, z - P.start.z) < 9) continue; const s = 0.5 + Math.pow(r(), 2) * 2.3; rocks[(r() * 3) | 0].push({ x, z, y: h - s * 0.12, a: r() * 6, rx: (r() - 0.5) * 0.5, rz: (r() - 0.5) * 0.5, s, v: 0.75 + r() * 0.35 }); addRound({ x, z, r: s * 0.85 }); }
  survey(shade);
  const L = leafy(), G = leafy({ crouch: true }), warm = [1.55, 1.3, 1.2];
  const two = (f, lists, o) => lists.forEach((l, i) => l.length && planted(f(20 + i * 7, false), f(20 + i * 7, true), l, L, scene, o));
  two(pine, kinds.pine); two(cedar, kinds.cedar); two(bamboo, kinds.bamboo);
  two((s, l) => crown(s, l, { H: 7, R: 2.7, sy: 0.72, layer: 2, tone: s > 21 ? [0.5, 0.56, 0.5] : [0.62, 0.86, 0.66], trunk: [0.55, 0.47, 0.42], cards: 120, size: 1.7 }), kinds.maple);
  two((s, l) => crown(s, l, { H: 9, R: 3.1, sy: 0.85, layer: 3, tone: warm.map((v) => v * 0.75), trunk: [0.5, 0.45, 0.4], cards: 130, size: 1.9 }), kinds.oak);
  two((s, l) => crown(s, l, { H: 11, R: 3.2, sy: 1.25, layer: 4, tone: [1.3, 1.25, 1], trunk: [0.55, 0.5, 0.45], cards: 170, size: 1.8 }), kinds.gold);
  rocks.forEach((l, i) => { const m = new Mesher(50 + i); m.vary = 0; m.blob(0, 0, 0, 1, tint(MAT.rock, [0x9a968c, 0x84827b, 0x8d8372][i]), 0.72, 0.22, 2, 1.15, 0.9); planted(m.geometry(), null, l, null, scene, { solidMat: solid }); });
  const reeds = [], lil = []; for (const c of cover) { const n = c.r * c.r * 3.1 * (0.5 + 0.5 * dense); for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * c.r, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d; reeds.push({ x, z, y: height(x, z) - 0.05, a: r() * 6, s: 0.95 + r() * 0.35, v: 0.85 + r() * 0.3 }); } }
  for (let i = 0; i < 90 * dense; i++) { const line = [[-226, -92, -160, -52], [-104, -60, -38, -84], [-38, -84, 70, -96], [70, -96, 226, -40]][i % 4], t = r(), sd = (r() < 0.5 ? -1 : 1) * (3.4 + r() * 2.6), x0 = line[0] + (line[2] - line[0]) * t, z0 = line[1] + (line[3] - line[1]) * t; for (let k = 0; k < 9; k++) { const x = x0 + sd * 0.4 + (r() - 0.5) * 3, z = z0 + sd + (r() - 0.5) * 3; if (height(x, z) > 2.2 && roadDist(x, z) > 2.4 && !boxes.some((b) => Math.hypot(b.x - x, b.z - z) < b.hw + b.hd) && !inZone(x, z)) lil.push({ x, z, y: height(x, z) - 0.03, a: r() * 6, s: 0.85 + r() * 0.4 }); } }
  planted(pampas(), null, reeds, G, scene, { tile: 45, layer: 1, reach: 150, shadow: !touch }); planted(lily(), null, lil, L, scene, { tile: 60, layer: 1, reach: 70, shadow: false });
  return { trees: Object.values(kinds).flat().reduce((s, l) => s + l.length, 0), reeds: reeds.length, lilies: lil.length };
}
