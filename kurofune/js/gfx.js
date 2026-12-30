// Textures, materials and the picture itself: ambient shadow, haze, sun shafts, bloom, film response.
import * as THREE from '../vendor/three.module.min.js';

export const touch = typeof matchMedia !== 'undefined' && (matchMedia('(pointer: coarse)').matches || /[?&]touch/.test(location.search));
const here = (p) => new URL('../' + p, import.meta.url).href;

// ---------------------------------------------------------------- loading
const image = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Could not load ' + src)); i.src = here('tex/' + src); });
export async function layers(names, size, srgb) { // one array texture, one layer per picture
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.globalCompositeOperation = 'copy';
  const data = new Uint8Array(size * size * 4 * names.length), pics = await Promise.all(names.map((n) => image(n + '.webp')));
  pics.forEach((p, i) => { x.drawImage(p, 0, 0, size, size); data.set(x.getImageData(0, 0, size, size).data, i * size * size * 4); });
  const t = new THREE.DataArrayTexture(data, size, size, names.length); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = touch ? 2 : 8; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}
export async function single(name, srgb) { const t = new THREE.Texture(await image(name + '.webp')); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; return t; }
export const bytes = async (path) => { const r = await fetch(here(path)); if (!r.ok) throw new Error('Could not load ' + path); return r.arrayBuffer(); };

export const TEX = {};
export const SURF = ['plain', 'planks', 'beam', 'thatch', 'tile', 'plaster', 'daub', 'stone', 'shoji', 'cloth', 'canvas', 'straw', 'bark', 'rock', 'scale'];
export const LEAF = ['l_pine', 'l_cedar', 'l_maple', 'l_oak', 'l_gold', 'l_bamboo', 'l_plume', 'l_lily', 'm_bark'];
export async function loadTextures() {
  const n = touch ? 512 : 1024;
  [TEX.surfC, TEX.surfN, TEX.groundC, TEX.groundN, TEX.leaf, TEX.sea, TEX.puff] = await Promise.all([
    layers(SURF.map((s) => `m_${s}_c`), touch ? 256 : 512, true), layers(SURF.map((s) => `m_${s}_n`), touch ? 256 : 512, false),
    layers(['grass', 'litter', 'rock', 'sand', 'path'].map((s) => `g_${s}_c`), n, true), layers(['grass', 'litter', 'rock', 'sand', 'path'].map((s) => `g_${s}_n`), n, false),
    layers(LEAF.map((s) => (s === 'm_bark' ? 'm_bark_c' : s)), touch ? 256 : 512, true), single('w_sea', false), single('l_puff', true)]);
}

// ---------------------------------------------------------------- materials
export const noiseGLSL = `
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return .5*ns(p)+.3*ns(p*2.1+7.)+.2*ns(p*4.3+3.);}`;
export const bumpGLSL = `
vec3 bump(vec3 N,vec3 P,vec2 uv,vec2 n){vec3 a=dFdx(P),b=dFdy(P);vec2 c=dFdx(uv),d=dFdy(uv);vec3 p=cross(b,N),q=cross(N,a);vec3 T=p*c.x+q*d.x,B=p*c.y+q*d.y;float m=max(dot(T,T),dot(B,B));if(m<1e-14)return N;float s=inversesqrt(m);return normalize(T*s*n.x+B*s*n.y+N);}`;

// Everything built from code shares this: colour per vertex, surface per layer.
// Posts and rails between the camera and the player are thinned out, so he is never hidden behind a pillar.
export const cut = { who: null, at: { value: new THREE.Vector4() }, foot: { value: 0 } };
const cutGLSL = touch ? '' : 'if(cutAt.w>0.&&vViewPosition.z<cutAt.w-.55&&vWp.y>cutFoot+.3){float cr=length((gl_FragCoord.xy-cutAt.xy)*vec2(1.5,1.))/cutAt.z;if(fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))>smoothstep(.55,1.05,cr)*1.02+.0)discard;}';
export function surface(opt = {}) {
  const { bumpy = 1, uniforms = {}, vertex = '', fragment = '', key = '', decl = '', lights = '', ...rest } = opt;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, ...rest });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { sC: { value: TEX.surfC }, sN: { value: TEX.surfN }, cutAt: cut.at, cutFoot: cut.foot }, uniforms);
    s.vertexShader = 'attribute float layer;varying vec2 vT;varying float vL;varying vec3 vWp;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvT=uv;vL=layer;').replace('#include <project_vertex>', `${vertex}\n#include <project_vertex>\nvec4 wq=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwq=instanceMatrix*wq;\n#endif\nvWp=(modelMatrix*wq).xyz;`);
    s.fragmentShader = `uniform highp sampler2DArray sC,sN;varying vec2 vT;varying float vL;varying vec3 vWp;uniform vec4 cutAt;uniform float cutFoot;${decl}${noiseGLSL}${bumpGLSL}\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n${cutGLSL}vec3 uL=vec3(vT,floor(vL+.5));vec3 tc=texture(sC,uL).rgb,tn=texture(sN,uL).rgb;diffuseColor.rgb*=min(tc*4.1,vec3(3.));diffuseColor.rgb*=.84+.3*ns(vWp.xz*.35+vWp.y*.4);${fragment}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness*clamp(tn.b,.25,1.);')
      .replace('#include <normal_fragment_maps>', `normal=bump(normal,-vViewPosition,vT,(tn.xy*2.-1.)*${bumpy.toFixed(2)});`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${lights}`);
  };
  m.customProgramCacheKey = () => 'surface' + bumpy + key;
  return m;
}

// ---------------------------------------------------------------- the picture
const quadV = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
const pass = (uniforms, frag) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])), vertexShader: quadV, fragmentShader: 'varying vec2 u;' + frag });
const rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });

export class Picture {
  constructor(r) {
    this.r = r; this.main = rt({ depthBuffer: true, samples: touch ? 2 : 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.ao = rt({ type: THREE.UnsignedByteType }); this.lit = rt(); this.ray = rt(); this.down = [0, 1, 2, 3, 4].map(() => rt()); this.up = [0, 1, 2, 3].map(() => rt());
    this.look = { fog: new THREE.Color(0.6, 0.7, 0.8), sunFog: new THREE.Color(1, 0.8, 0.5), sun: new THREE.Vector3(0, 1, 0), dens: 0.0022, fall: 0.03, base: 0, exposure: 1, warm: 0, sat: 1, storm: 0, flash: 0, hurt: 0, night: 0, t: 0, rays: 1, blur: 0 };
    const V2 = () => new THREE.Vector2(), M = () => new THREE.Matrix4();
    const rebuild = `uniform highp sampler2D d;uniform mat4 ip;vec3 vp(vec2 q){float z=texture2D(d,q).r;vec4 p=ip*vec4(q*2.-1.,z*2.-1.,1.);return p.xyz/p.w;}`;
    this.mAO = pass({ d: this.main.depthTexture, ip: M(), px: V2(), k: 1 }, `${rebuild}uniform vec2 px;uniform float k;
      float h(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
      void main(){vec2 c=(floor(u/px)+.5)*px;float z=texture2D(d,c).r;if(z>=1.){gl_FragColor=vec4(1.);return;}vec3 P=vp(c);vec3 r=vp(c+vec2(px.x,0.))-P,l=P-vp(c-vec2(px.x,0.)),t=vp(c+vec2(0.,px.y))-P,b=P-vp(c-vec2(0.,px.y));
        vec3 N=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b));float a=h(gl_FragCoord.xy)*6.2832,o=0.;float R=clamp(k/-P.z,.004,.16);float asp=px.y/px.x;
        for(int i=0;i<${touch ? 7 : 13};i++){float f=(float(i)+.5)/${touch ? '7.' : '13.'};float w=a+float(i)*2.39996;vec2 q=(floor((c+vec2(cos(w),sin(w)*asp)*R*f)/px)+.5)*px;vec3 v=vp(q)-P;float e=dot(v,v);o+=max(dot(v,N)-.012*-P.z*.12-.02,0.)/(e+.05)*step(e,2.6);}
        o=1.-o*${touch ? '.36' : '.2'}*smoothstep(170.,60.,-P.z);gl_FragColor=vec4(vec3(clamp(o,0.,1.)),1.);}`);
    this.mLit = pass({ c: this.main.texture, d: this.main.depthTexture, ao: this.ao.texture, ip: M(), iv: M(), eye: new THREE.Vector3(), apx: V2(), sun: this.look.sun, fogC: this.look.fog, sunC: this.look.sunFog, dens: 0, fall: 0, base: 0 }, `uniform sampler2D c,ao;uniform mat4 iv;uniform vec3 eye,sun,fogC,sunC;uniform vec2 apx;uniform float dens,fall,base;${rebuild}
      vec4 hz(vec2 q,float z){if(z>=1.)return vec4(fogC,0.);vec3 D=(iv*vec4(vp(q),1.)).xyz-eye;float L=length(D);vec3 V=D/max(L,.001);
        // haze thins with height: integrate an exponential layer along the ray
        float f=fall*V.y,opt=dens*exp(-fall*max(eye.y-base,0.))*(abs(f)>1e-5?(1.-exp(-clamp(L*f,-30.,30.)))/f:L),g=max(dot(V,sun),0.);return vec4(fogC+sunC*(pow(g,6.)*.5+pow(g,40.)*.35),clamp(1.-exp(-max(opt,0.)),0.,1.));}
      void main(){vec3 k=max(texture2D(c,u).rgb,0.);float z=texture2D(d,u).r;
        if(z<1.){vec3 P=vp(u);float s=0.,w=0.;for(int x=-1;x<=2;x++)for(int y=-1;y<=2;y++){vec2 q=u+(vec2(x,y)-.5)*apx;float dz=abs(vp(q).z-P.z);float g=1./(1.+dz*dz*9.);s+=texture2D(ao,q).r*g;w+=g;}s/=max(w,.001);float l=dot(k,vec3(.3,.6,.1));k*=mix(s,1.,smoothstep(.6,3.,l)*.7);}
        // a smoothed edge pixel holds a near thing and a far one but only one depth: find both and haze it by how much of each it shows
        vec2 e=1./vec2(textureSize(d,0)),qn=u,qf=u;float zn=z,zf=z;for(int i=0;i<8;i++){vec2 q=u+vec2(i==0||i>5?1.:i>1&&i<5?-1.:0.,i<3?1.:i==3||i==7?0.:-1.)*e;float y=texture2D(d,q).r;if(y<zn){zn=y;qn=q;}if(y>zf){zf=y;qf=q;}}
        vec4 H=hz(u,z);if((1.-zn)>(1.-zf)*1.25){vec4 A=hz(qn,zn),B=hz(qf,zf);if(abs(A.a-B.a)>.02){vec3 a=texture2D(c,qn).rgb,b=texture2D(c,qf).rgb,s=a-b;float m=clamp(dot(k-b,s)/max(dot(s,s),1e-5),0.,1.);H=vec4(mix(B.rgb*B.a,A.rgb*A.a,m)/max(mix(B.a,A.a,m),1e-4),mix(B.a,A.a,m));}}
        k=mix(k,H.rgb,H.a);
        gl_FragColor=vec4(k,1.);}`);
    this.mDown = pass({ c: null, px: V2(), first: 0 }, `uniform sampler2D c;uniform vec2 px;uniform float first;vec3 s(vec2 o){vec3 k=texture2D(c,u+o*px).rgb;return first>.5?min(k,vec3(18.)):k;}
      void main(){vec3 k=s(vec2(0.))*.25+(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125+(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,-2.))+s(vec2(0.,2.)))*.0625;gl_FragColor=vec4(k,1.);}`);
    this.mUp = pass({ c: null, b: null, px: V2(), w: 0.6 }, `uniform sampler2D c,b;uniform vec2 px;uniform float w;void main(){vec3 k=vec3(0.);for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)k+=texture2D(c,u+vec2(x,y)*px).rgb*(x==0?2.:1.)*(y==0?2.:1.);gl_FragColor=vec4(mix(texture2D(b,u).rgb,k/16.,w),1.);}`);
    this.mRay = pass({ c: null, d: this.main.depthTexture, sp: V2(), on: 0 }, `uniform sampler2D c,d;uniform vec2 sp;uniform float on;void main(){vec3 k=vec3(0.);if(on>0.){vec2 s=(sp-u)/22.*.9;vec2 q=u+s*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));float w=1.;for(int i=0;i<22;i++){float z=texture2D(d,q).r;vec2 e=step(vec2(0.),q)*step(q,vec2(1.));vec3 v=min(texture2D(c,q).rgb,vec3(3.));k+=v*step(.99999,z)*w*e.x*e.y*smoothstep(.55,.0,length(q-sp));w*=.94;q+=s;}k*=on/22.;}gl_FragColor=vec4(k,1.);}`);
    this.mEnd = pass({ c: this.lit.texture, b: this.up[0].texture, ray: this.ray.texture, px: V2(), exposure: 1, sat: 1, warm: 0, t: 0, storm: 0, flash: 0, hurt: 0, night: 0, bloom: 0.09, blur: 0 }, `uniform sampler2D c,b,ray;uniform vec2 px;uniform float exposure,sat,warm,t,storm,flash,hurt,night,bloom,blur;
      float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      vec3 film(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
      void main(){vec3 k=texture2D(c,u).rgb;vec3 n=texture2D(c,u+vec2(0.,px.y)).rgb+texture2D(c,u-vec2(0.,px.y)).rgb+texture2D(c,u+vec2(px.x,0.)).rgb+texture2D(c,u-vec2(px.x,0.)).rgb;vec3 sh=k+(k-n*.25)*.35;k=clamp(sh,k*.6,k*1.5+.02);
        vec3 bl=texture2D(b,u).rgb;k=mix(k,bl,clamp(bloom+storm*.05+blur,0.,1.));k+=texture2D(ray,u).rgb;
        if(storm>0.){vec2 q=u/px;for(int i=0;i<3;i++){float f=float(i);vec2 p=q*vec2(1.,.02)*(.55+f*.35);p.x+=q.y*(.09+f*.03)*(.55+f*.35);float cx=floor(p.x),h1=hs(vec2(cx,3.+f));float y=fract(p.y*.16+t*(1.7+f*.5)+h1*9.);float ln=smoothstep(.5,.1,abs(fract(p.x)-.5));k+=vec3(.5,.58,.62)*step(.9,h1)*ln*smoothstep(0.,.1,y)*smoothstep(.34,.1,y)*storm*(.11-f*.025);}}
        k*=exposure;k+=flash*vec3(.45,.55,.7)*(.4+k);
        k=film(k*.86);k=pow(k,vec3(1./2.2));
        float l=dot(k,vec3(.3,.59,.11));k=mix(vec3(l),k,sat);
        k=mix(k,k*vec3(1.04,1.,.93)+vec3(.012,.004,-.012)*(1.-l),warm);k+=vec3(-.006,.004,.016)*(1.-smoothstep(0.,.45,l));k=mix(k,smoothstep(0.,1.,k),.22);
        vec2 v=u-.5;k*=1.-dot(v,v)*(.42+.25*storm);k=mix(k,vec3(.42,.05,.03),hurt*smoothstep(.2,.8,length(v))*.8);k+=(hs(u/px+fract(t)*61.)-.5)*.016;gl_FragColor=vec4(k,1.);}`);
    this.sc = new THREE.Scene(); this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mAO); this.q.frustumCulled = false; this.sc.add(this.q); this.cam = new THREE.Camera(); this.v = new THREE.Vector3();
  }
  size(w, h) {
    this.w = w; this.h = h; const s = (t, k) => t.setSize(Math.max(2, (w / k) | 0), Math.max(2, (h / k) | 0));
    this.main.setSize(w, h); this.lit.setSize(w, h); s(this.ao, 2); s(this.ray, 4); this.down.forEach((t, i) => s(t, 2 << i)); this.up.forEach((t, i) => s(t, 2 << i));
  }
  go(m, to) { this.q.material = m; this.r.setRenderTarget(to); this.r.render(this.sc, this.cam); }
  draw(scene, cam) {
    const r = this.r, L = this.look; r.setRenderTarget(this.main); cut.at.value.w = 0; if (cut.who) { const p = cut.who, v = this.v.set(p.x, p.y + 1, p.z).applyMatrix4(cam.matrixWorldInverse), z = -v.z; v.applyMatrix4(cam.projectionMatrix); if (z > 1) { cut.at.value.set((v.x * 0.5 + 0.5) * this.w, (v.y * 0.5 + 0.5) * this.h, 0.5 * this.h * cam.projectionMatrix.elements[5] * 1.15 / z, z); cut.foot.value = p.y; } } r.render(scene, cam); cut.at.value.w = 0;
    const A = this.mAO.uniforms; A.ip.value.copy(cam.projectionMatrixInverse); A.px.value.set(1 / this.w, 1 / this.h); A.k.value = 0.62 * cam.projectionMatrix.elements[5]; this.go(this.mAO, this.ao);
    const U = this.mLit.uniforms; U.ip.value.copy(cam.projectionMatrixInverse); U.iv.value.copy(cam.matrixWorld); U.eye.value.setFromMatrixPosition(cam.matrixWorld); U.apx.value.set(1 / this.ao.width, 1 / this.ao.height); U.dens.value = L.dens; U.fall.value = L.fall; U.base.value = L.base; this.go(this.mLit, this.lit);
    let src = this.lit; this.down.forEach((t, i) => { const D = this.mDown.uniforms; D.c.value = src.texture; D.px.value.set(1 / src.width, 1 / src.height); D.first.value = i ? 0 : 1; this.go(this.mDown, t); src = t; });
    for (let i = 3; i >= 0; i--) { const D = this.mUp.uniforms; D.c.value = src.texture; D.b.value = this.down[i].texture; D.px.value.set(1 / src.width, 1 / src.height); D.w.value = 0.62; this.go(this.mUp, this.up[i]); src = this.up[i]; }
    this.v.copy(L.sun).multiplyScalar(900).add(U.eye.value).project(cam); const seen = this.v.z < 1 && Math.abs(this.v.x) < 1.5 && Math.abs(this.v.y) < 1.5; const R = this.mRay.uniforms; R.c.value = this.down[1].texture; R.sp.value.set(this.v.x * 0.5 + 0.5, this.v.y * 0.5 + 0.5); R.on.value = seen ? L.rays * 0.32 * (1 - L.storm) : 0; this.go(this.mRay, this.ray);
    const E = this.mEnd.uniforms; E.px.value.set(1 / this.w, 1 / this.h); for (const k of ['exposure', 'sat', 'warm', 't', 'storm', 'flash', 'hurt', 'night', 'blur']) E[k].value = L[k]; this.go(this.mEnd, null);
  }
}
