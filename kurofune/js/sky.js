// Hour of day, sky, and the light the sky throws on everything else.
import * as THREE from '../vendor/three.module.min.js';
import { noiseGLSL } from './gfx.js';
import { lerp } from './util.js';

const C = (r, g, b) => new THREE.Color(r, g, b);
const KEYS = [ // hour, zenith, horizon, sun or moon, its strength, fill, night, exposure
  [0, C(0.006, 0.013, 0.034), C(0.02, 0.036, 0.07), C(0.56, 0.72, 1), 0.5, 1.1, 1, 2.1], [4.7, C(0.008, 0.016, 0.04), C(0.03, 0.045, 0.08), C(0.56, 0.72, 1), 0.42, 1.1, 1, 2.1],
  [5.7, C(0.05, 0.1, 0.22), C(0.62, 0.34, 0.22), C(1, 0.5, 0.26), 1.3, 1.05, 0.2, 1.25], [6.8, C(0.1, 0.2, 0.42), C(0.92, 0.62, 0.38), C(1, 0.66, 0.38), 3.4, 1, 0, 0.98],
  [9, C(0.1, 0.25, 0.58), C(0.56, 0.7, 0.84), C(1, 0.9, 0.76), 4.4, 1, 0, 0.88], [14.5, C(0.1, 0.25, 0.58), C(0.58, 0.7, 0.82), C(1, 0.9, 0.75), 4.4, 1, 0, 0.88],
  [17, C(0.1, 0.19, 0.42), C(0.94, 0.62, 0.36), C(1, 0.62, 0.32), 3.7, 1, 0, 0.96], [18.4, C(0.05, 0.08, 0.2), C(0.72, 0.3, 0.17), C(1, 0.42, 0.22), 1.2, 1.05, 0.25, 1.3],
  [19.5, C(0.012, 0.024, 0.066), C(0.09, 0.07, 0.11), C(0.56, 0.68, 1), 0.3, 1.1, 0.85, 1.95], [20.5, C(0.006, 0.013, 0.034), C(0.02, 0.036, 0.07), C(0.56, 0.72, 1), 0.5, 1.1, 1, 2.1], [24, C(0.006, 0.013, 0.034), C(0.02, 0.036, 0.07), C(0.56, 0.72, 1), 0.5, 1.1, 1, 2.1],
];
export const env = { zen: C(0, 0, 0), hor: C(0, 0, 0), sunCol: C(0, 0, 0), sunFog: C(0, 0, 0), fog: C(0, 0, 0), power: 1, night: 0, storm: 0, sunDir: new THREE.Vector3(0, 1, 0), exposure: 1 };

const U = { zen: { value: env.zen }, hor: { value: env.hor }, sun: { value: env.sunDir }, sc: { value: env.sunCol }, fogC: { value: env.fog }, sunC: { value: env.sunFog }, power: { value: 1 }, night: { value: 0 }, storm: { value: 0 }, t: { value: 0 }, far: { value: 1 } };
const frag = (forLight) => `varying vec3 d;uniform vec3 zen,hor,sun,sc,fogC,sunC;uniform float night,storm,t,far,power;${noiseGLSL}
float f5(vec2 p){float s=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<5;i++){s+=a*ns(p);p=m*p+3.1;a*=.5;}return s;}
vec3 haze(vec3 v){float g=max(dot(v,sun),0.);return fogC+sunC*(pow(g,6.)*.5+pow(g,40.)*.35);}
void main(){vec3 v=normalize(d);float e=v.y;float s=max(dot(v,sun),0.);
  vec3 c=mix(hor,zen,1.-exp(-max(e,0.)*3.6));c+=sunC*(pow(s,5.)*.22+pow(s,60.)*.5);
  ${forLight ? `if(e<0.)c=mix(hor*.5,(vec3(.13,.115,.075)*(zen*2.+hor+sc*power*max(sun.y,0.)*.32)),smoothstep(0.,-.25,e));` : `
  // stars and moon
  if(night>.02){float a=atan(v.x,-v.z);vec2 g=vec2(a*62.,e*96.);vec2 id=floor(g);float h=hs(id);c+=vec3(.8,.88,1.)*step(.985,h)*smoothstep(.32,.0,length(fract(g)-.5))*night*(1.-storm)*smoothstep(.04,.3,e)*.55*(.5+.5*sin(t*2.+h*90.));}
  float disc=smoothstep(.99955,.99972,s);`}
  // two cloud decks, shaded by looking a little way toward the light
  if(e>.005){vec2 w=v.xz/(e+.16);vec2 L=normalize(sun.xz+1e-4);float thin=smoothstep(.005,.2,e);
    vec2 p=w*1.05+vec2(t*.006,t*.003)*(1.+storm*5.);float n=f5(p),cov=mix(.5,.26,storm);float den=smoothstep(cov,cov+.3,n);float sh=f5(p+L*.16)-n;
    float light=clamp(.62-sh*2.6,0.,1.);vec3 lit=mix(zen*1.25+hor*.35,sc*power*.30+hor*.55,light);lit+=sc*power*pow(s,7.)*.55*(1.-den);
    lit=mix(lit,vec3(.085,.105,.125)*(1.1-sh*3.),storm);c=mix(c,lit,den*thin*mix(.86,1.,storm));
    float ci=f5(vec2(w.x*.5+w.y*.22,w.y*2.1)*.62+vec2(t*.002,9.));c=mix(c,sc*power*.26+hor*.62,smoothstep(.5,.86,ci)*thin*(1.-den)*(1.-storm)*.5*(1.-night*.7));
    ${forLight ? '' : 'c+=mix(sc*26.,vec3(1.5,1.6,1.8),night)*(disc+pow(s,1400.)*.05)*(1.-den*.72)*(1.-storm);'}
  }
  ${forLight ? '' : `// far ranges to the north, each paler than the last
  float a=atan(v.x,-v.z),n=smoothstep(-.7,.15,-v.z/max(length(v.xz),.001))*far;
  for(int i=0;i<4;i++){float k=float(i);float r=(.088-.018*k)*n*(.55+.9*fb(vec2(a*(2.6+k*1.7)+k*7.,k)))+.012*fb(vec2(a*(26.+k*14.),k*3.))*n;vec3 m=mix(haze(v),zen*.34+hor*.06,.2+.17*k);m=mix(m,vec3(.05,.065,.08),storm*.8);c=mix(c,m,smoothstep(r+.0012,r-.0012,e)*step(-.05,e)*step(.001,n));}
  c=mix(c,mix(haze(v),vec3(.07,.088,.105),storm),exp(-max(e,0.)*mix(22.,11.,storm)));`}
  gl_FragColor=vec4(max(c,0.),1.);}`;
const dome = (light) => { const m = new THREE.Mesh(new THREE.SphereGeometry(light ? 50 : 1300, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: U, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: frag(light) })); m.frustumCulled = false; m.renderOrder = -10; return m; };
export const makeSky = () => dome(false);

// How dark it is for whoever is looking for you. Kept apart from the light, so repainting the sky never changes the rules.
const DARK = [[0, 1], [4.6, 1], [6, 0.15], [8.5, 0], [15, 0], [17.6, 0.1], [19, 0.7], [20.2, 1], [24, 1]];
export function darkness(h) { h = ((h % 24) + 24) % 24; let i = 0; while (DARK[i + 1][0] < h) i++; const a = DARK[i], b = DARK[i + 1]; return lerp(a[1], b[1], (h - a[0]) / (b[0] - a[0])); }

const wash = C(0.075, 0.093, 0.11);
export function setHour(h, storm = 0) {
  h = ((h % 24) + 24) % 24; let i = 0; while (KEYS[i + 1][0] < h) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = (h - a[0]) / (b[0] - a[0]);
  env.zen.lerpColors(a[1], b[1], t); env.hor.lerpColors(a[2], b[2], t); env.sunCol.lerpColors(a[3], b[3], t); env.power = lerp(a[4], b[4], t) * (1 - storm * 0.84); env.night = lerp(a[6], b[6], t); env.storm = storm; env.exposure = lerp(a[7], b[7], t) * (1 + storm * 0.35);
  if (storm) { env.zen.lerp(C(0.05, 0.065, 0.085), storm); env.hor.lerp(C(0.1, 0.125, 0.145), storm); env.sunCol.lerp(C(0.62, 0.74, 0.85), storm); }
  const day = h > 5.2 && h < 18.9, ph = day ? (h - 5.2) / 13.7 : ((h + 24 - 18.9) % 24) / 10.3, el = Math.sin(ph * Math.PI);
  env.sunDir.set(Math.cos(ph * Math.PI) * 0.9, 0.06 + el * 0.72, 0.5).normalize();
  env.fog.copy(env.hor).multiplyScalar(0.8).lerp(env.zen, 0.2).lerp(wash, storm); env.sunFog.copy(env.sunCol).multiplyScalar(env.power * 0.2 * (1 - storm) * (1 - env.night * 0.6));
  U.power.value = env.power; U.night.value = env.night; U.storm.value = storm;
}
export const tickSky = (t) => { U.t.value = t; };

// Image-based light, refreshed as the day moves on.
export class SkyLight {
  constructor(r) { this.g = new THREE.PMREMGenerator(r); this.s = new THREE.Scene(); this.s.add(dome(true)); this.key = null; }
  apply(scene, hour, storm) {
    const k = Math.round(hour * 3) + storm * 100; if (k === this.key) return; this.key = k;
    const old = this.t; this.t = this.g.fromScene(this.s, 0.03, 0.1, 100); scene.environment = this.t.texture; old?.dispose();
  }
}
