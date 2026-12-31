// The sea: the same swell the ships ride, with ripples, shallows, surf, wakes and reflections.
import * as THREE from '../vendor/three.module.min.js';
import { GRID, heights } from './terrain.js';
import { env } from './sky.js';
import { TEX, noiseGLSL, touch } from './gfx.js';
import { PLAN } from './ships.js';

export function makeWater() {
  const N = GRID.n + 1, map = new THREE.DataTexture(THREE.DataUtils ? Uint16Array.from(heights, (h) => THREE.DataUtils.toHalfFloat(h)) : heights, N, N, THREE.RedFormat, THREE.HalfFloatType); map.minFilter = map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
  const mat = new THREE.ShaderMaterial({ fog: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, // drawn over the sand, so that thin water shows it
    uniforms: { t: { value: 0 }, amp: { value: 1 }, map: { value: map }, sea: { value: TEX.sea }, hor: { value: env.hor }, zen: { value: env.zen }, sun: { value: env.sunDir }, sc: { value: env.sunCol }, power: { value: 1 }, night: { value: 0 }, storm: { value: 0 }, eye: { value: new THREE.Vector3() }, mir: { value: null }, mm: { value: new THREE.Matrix4() }, hasMir: { value: 0 }, ship: { value: new THREE.Vector4() }, shipS: { value: new THREE.Vector3(0, 19, 5.6) }, plan: { value: PLAN }, hullM: { value: [0, 1, 2, 3].map(() => new THREE.Matrix4()) }, hullK: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) } },
    vertexShader: `uniform float t,amp;uniform sampler2D map;uniform vec3 eye;uniform mat4 mm;varying vec3 w;varying vec4 mu;varying float hh;void main(){vec3 q=position;q.x=eye.x+sign(q.x)*pow(abs(q.x),2.4)*1500.;q.z=eye.z+sign(q.z)*pow(abs(q.z),2.4)*1500.;
      hh=.28*sin(q.x*.06+t*.9)+.22*sin(q.z*.08-t*1.1+q.x*.03)+.12*sin((q.x+q.z)*.17+t*1.7);
      vec2 u=(q.xz-vec2(${GRID.x0}.,${GRID.z0}.))/${GRID.size}.;if(u==clamp(u,0.,1.))hh*=mix(.42,1.,smoothstep(-.2,-2.4,textureLod(map,(u*${GRID.n}.+.5)/${N}.,0.).r)); // the swell dies away in the shallows
      mu=mm*vec4(q.x,0.,q.z,1.);q.y=hh*amp;w=q;gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}`,
    fragmentShader: `uniform float t,amp,night,storm,power,hasMir;uniform sampler2D map,sea,mir;uniform vec3 hor,zen,sun,sc,eye;uniform vec4 ship;uniform vec3 shipS;uniform sampler2D plan;uniform mat4 hullM[4];uniform vec4 hullK[4];varying vec3 w;varying vec4 mu;varying float hh;${noiseGLSL}
    vec2 rp(vec2 u){return texture2D(sea,u).xy*2.-1.;}
    // hulls keep the sea out: nothing is drawn between a ship's own planks
    void dry(mat4 m,vec4 k){vec3 q=(m*vec4(w,1.)).xyz;if(abs(q.z)<k.y&&abs(q.x)<k.y&&q.y>k.z&&q.y<k.z+k.w+3.){float b=texture2D(plan,vec2(q.z/k.y*.5+.5,(k.x+clamp((q.y-k.z)/k.w,0.,1.)*.96875+.015625)/3.)).r;if(abs(q.x)<b-.07)discard;}}
    void main(){vec2 p=w.xz;dry(hullM[0],hullK[0]);dry(hullM[1],hullK[1]);dry(hullM[2],hullK[2]);dry(hullM[3],hullK[3]);vec2 q=(p-vec2(${GRID.x0}.,${GRID.z0}.))/${GRID.size}.;float inside=step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.);
      float bed=mix(-15.,texture2D(map,(q*${GRID.n}.+.5)/${N}.).r,inside);float dep=max(w.y-bed,0.);float dist=length(w-eye);vec3 V=normalize(eye-w);
      // slope of the swell, then three scales of ripple
      vec2 g=vec2(.0168*cos(p.x*.06+t*.9)+.0066*cos(p.y*.08-t*1.1+p.x*.03)+.0204*cos((p.x+p.y)*.17+t*1.7),.0176*cos(p.y*.08-t*1.1+p.x*.03)+.0204*cos((p.x+p.y)*.17+t*1.7))*amp;
      float calm=smoothstep(0.,3.,dep);float near=exp(-dist*.012),mid=exp(-dist*.0028);
      vec2 r=rp(p*.021+vec2(t*.011,-t*.007))*1.05*mid+rp(p*.067+vec2(-t*.017,t*.021)+.37)*.85*mid+rp(p*.21+vec2(t*.05,t*.036))*.55*near+rp(p*.0063+vec2(t*.003,.2))*.5;
      vec3 N=normalize(vec3(-g.x-r.x*(.17+.2*storm)*(.4+.6*calm),1.,-g.y-r.y*(.17+.2*storm)*(.4+.6*calm)));
      float nv=max(dot(N,V),.02);float fr=.02+.98*pow(1.-nv,5.);fr*=mix(1.,.62,smoothstep(200.,900.,dist)*.5);
      vec3 R=reflect(-V,N);R.y=abs(R.y);vec3 sk=mix(hor,zen,1.-exp(-R.y*3.6));sk+=sc*power*.18*pow(max(dot(R,sun),0.),6.)*(1.-storm);
      if(hasMir>.5){vec2 m=mu.xy/mu.w+N.xz*vec2(.11,.16)*(1.-smoothstep(60.,600.,dist)*.6);vec4 k=texture2D(mir,clamp(m,.002,.998));sk=mix(sk,k.rgb,.92*k.a);}
      // light through the water: sand near the shore, bottle green, then deep blue
      vec3 sky=(zen*.9+hor*.6);float lit=power*max(sun.y,.08);vec3 sand=vec3(.46,.38,.25)*(sc*lit*.3+sky*.45);
      vec3 ab=exp(-dep*vec3(.62,.2,.17)*1.15);vec3 body=vec3(.012,.078,.088)*(sc*lit*.55+sky*1.1);body=mix(body,vec3(.03,.055,.06)*(sky*3.),storm*.7);
      float back=pow(max(dot(V,-normalize(vec3(sun.x,0.,sun.z))),0.),3.)*clamp(hh*amp*1.1+.35,0.,1.);body+=vec3(.02,.12,.10)*sc*power*back*.32;
      vec3 c=body*(1.-ab)+sand*ab*(.8+.35*rp(p*.13+vec2(t*.02,-t*.03)).x*calm);c=mix(c,sk,fr);
      vec3 H=normalize(V+sun);float nh=max(dot(N,H),0.);float gl=pow(nh,mix(900.,220.,smoothstep(0.,400.,dist)))*7.+pow(nh,70.)*.18;c+=sc*power*gl*(1.-storm)*step(0.,sun.y)*(.4+.6*(1.-night*.4));
      // surf, crests and wake
      float f1=texture2D(sea,p*.075+vec2(t*.012,0.)).b,f2=texture2D(sea,p*.19-vec2(0.,t*.02)).b;float lace=f1*.6+f2*.55;
      // off: how many metres of water lie between here and dry sand. The tongue of each wave carries a thin bright lip, with torn lace behind it.
      vec2 px=vec2(3./${GRID.size}.,0.);float slope=length(vec2(texture2D(map,q+px.xy).r-texture2D(map,q-px.xy).r,texture2D(map,q+px.yx).r-texture2D(map,q-px.yx).r))/6.;float off=dep/clamp(slope,.04,.6);
      float roll=sin(dep*3.3+t*1.15+ns(p*.09)*5.)*.5+.5;float sh=smoothstep(1.45,.05,dep);float wide=.35+1.3*ns(p*.35+vec2(0.,t*.12));float lip=smoothstep(wide,wide*.35,off)*(.35+.65*smoothstep(.3,.62,lace));
      float foam=max(lip*.85,sh*(.35+.65*roll)*smoothstep(.62-.12*sh,1.02-.12*sh,lace+roll*.24*sh)*.85);
      float cap=smoothstep(.36-.2*storm,.62,hh*amp*.32+(ns(p*.11+t*.1)-.5)*.75)*smoothstep(.45,.85,lace)*(.12+storm*1.)*mid*step(.6,dep);foam=max(foam*inside,cap);
      vec2 o=p-ship.xy;float cs=cos(ship.z),sn=sin(ship.z);float al=o.x*sn+o.y*cs,ac=abs(o.x*cs-o.y*sn);float sp=clamp(abs(ship.w)/8.,0.,1.);
      if(sp>.03&&abs(al)<130.){float bk=max(-al+shipS.y*.44,0.),aft=-al-shipS.y*.42;float hw=shipS.z*.40+bk*.17+(ns(vec2(al*.35,1.))-.5)*.5;float arm=exp(-pow((ac-hw)/(.30+bk*.022),2.))*step(-shipS.y*.5,-al)*exp(-bk*.045);float tr=smoothstep(1.,.25,ac/(shipS.z*.42+max(aft,0.)*.045))*smoothstep(-1.5,1.,aft)*exp(-max(aft,0.)*.035);float hull=smoothstep(1.1,.0,abs(ac-shipS.z*.47))*step(abs(al),shipS.y*.42)*.45;float x=clamp(max(max(arm*1.05,tr*.95),hull)*sp,0.,1.);float br=ns(p*1.7+vec2(0.,t*.6))*.35+lace*.75;foam=max(foam,smoothstep(1.02-x*.78,1.35-x*.62,br+.12)*min(1.,x*2.2));}
      vec3 white=vec3(.78,.82,.82)*(sc*lit*.62+sky*.85+.02);c=mix(c,white,clamp(foam,0.,1.)*.92);
      float film=1.-exp(-dep*5.5);gl_FragColor=vec4(c,mix(1.,clamp(max(film+fr*.5,foam*smoothstep(0.,.25,off)),0.,1.),inside));}` });
  const g = new THREE.PlaneGeometry(2, 2, touch ? 130 : 200, touch ? 130 : 200); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 5; return m;
}

// Tell the sea where the hulls are. A sinking one is left out, so that it fills.
export function keepDry(water, ships) { const U = water.material.uniforms; ships.forEach((b, i) => { const on = b.g.visible && !(b.sink > 0); if (!on) { U.hullK.value[i].set(0, 0, 0, 1); return; } b.g.updateMatrix(); U.hullM.value[i].copy(b.g.matrix).invert(); U.hullK.value[i].set(...b.dry); }); }

// A second look at the world from under the surface, for desktop machines.
export class Mirror {
  constructor(water) { this.w = water; this.rt = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 0 }); this.cam = new THREE.PerspectiveCamera(); this.pl = new THREE.Plane(); this.c4 = new THREE.Vector4(); this.q = new THREE.Vector4(); water.material.uniforms.mir.value = this.rt.texture; }
  size(w, h) { this.rt.setSize(Math.max(8, w >> 1), Math.max(8, h >> 1)); }
  draw(r, scene, cam, hide) {
    const U = this.w.material.uniforms, v = this.cam, e = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld); if (e.y < 0.3) { U.hasMir.value = 0; return; }
    const f = new THREE.Vector3(0, 0, -1).applyMatrix4(new THREE.Matrix4().extractRotation(cam.matrixWorld)), up = new THREE.Vector3(0, 1, 0).applyMatrix4(new THREE.Matrix4().extractRotation(cam.matrixWorld));
    v.position.set(e.x, -e.y, e.z); v.up.set(up.x, -up.y, up.z); v.lookAt(e.x + f.x, -e.y - f.y, e.z + f.z); v.near = cam.near; v.far = cam.far; v.projectionMatrix.copy(cam.projectionMatrix); v.updateMatrixWorld(); v.matrixWorldInverse.copy(v.matrixWorld).invert();
    U.mm.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    this.pl.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -0.05, 0)).applyMatrix4(v.matrixWorldInverse); const c = this.c4.set(this.pl.normal.x, this.pl.normal.y, this.pl.normal.z, this.pl.constant), P = v.projectionMatrix, E = P.elements, q = this.q;
    q.set((Math.sign(c.x) + E[8]) / E[0], (Math.sign(c.y) + E[9]) / E[5], -1, (1 + E[10]) / E[14]); c.multiplyScalar(2 / c.dot(q)); E[2] = c.x; E[6] = c.y; E[10] = c.z + 1; E[14] = c.w;
    const was = hide.map((o) => o.visible), au = r.shadowMap.autoUpdate; hide.forEach((o) => (o.visible = false)); r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.setClearColor(0, 1); r.clear(); r.render(scene, v); r.shadowMap.autoUpdate = au; hide.forEach((o, i) => (o.visible = was[i])); U.hasMir.value = 1;
  }
}
