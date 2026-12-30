// Smoke, spray, dust and fire: camera-facing cards lit by the hour, and flames drawn by noise.
import * as THREE from '../vendor/three.module.min.js';
import { noiseGLSL, TEX } from './gfx.js';

export const air = { sun: { value: new THREE.Color(1, 1, 1) }, sky: { value: new THREE.Color(0.5, 0.6, 0.7) }, t: { value: 0 } }; // light falling on smoke

export class Puffs {
  constructor(n) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    this.n = n; this.at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); this.look = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('at', this.at); g.setAttribute('look', this.look); g.instanceCount = 0; this.g = g;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { puff: { value: TEX.puff }, ...air },
      vertexShader: 'attribute vec4 at,look;varying vec2 u;varying vec4 k;varying float r;void main(){u=uv;k=look;float a=float(gl_InstanceID)*2.4+at.w*.18;r=a;vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy;vec4 p=viewMatrix*vec4(at.xyz,1.);p.xy+=q*at.w;gl_Position=projectionMatrix*p;}',
      fragmentShader: 'uniform sampler2D puff;uniform vec3 sun,sky;varying vec2 u;varying vec4 k;varying float r;void main(){vec4 t=texture2D(puff,u);float up=(u.x-.5)*sin(r)+(u.y-.5)*cos(r);gl_FragColor=vec4(k.rgb*(sky*.95+sun*(.34+.5*up)),t.a*k.a);if(gl_FragColor.a<.004)discard;}' });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.layers.set(1); this.i = 0;
  }
  begin() { this.i = 0; }
  put(x, y, z, size, c, a) { if (this.i >= this.n) return; const o = this.i++ * 4, A = this.at.array, L = this.look.array; A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = size; L[o] = c.r; L[o + 1] = c.g; L[o + 2] = c.b; L[o + 3] = a; }
  end() { this.g.instanceCount = this.i; this.at.needsUpdate = this.look.needsUpdate = true; }
}

// spots: [x, y, z, width, height]
export function makeFire(spots) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); const at = [], sz = [];
  for (const [x, y, z, w, h] of spots) { at.push(x, y, z, Math.random() * 40); sz.push(w, h); } g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at), 4)); g.setAttribute('sz', new THREE.InstancedBufferAttribute(new Float32Array(sz), 2)); g.instanceCount = spots.length;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, uniforms: { t: air.t, k: { value: 1 } },
    vertexShader: 'attribute vec4 at;attribute vec2 sz;varying vec2 u;varying float s;void main(){u=uv;s=at.w;vec3 r=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));vec3 p=at.xyz+r*position.x*sz.x+vec3(0.,position.y*sz.y,0.);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
    fragmentShader: `uniform float t,k;varying vec2 u;varying float s;${noiseGLSL}
      void main(){vec2 q=u;float x=(q.x-.5)*2.;float n=fb(vec2(x*2.2+s,q.y*2.6-t*2.3+s));float n2=ns(vec2(x*5.+s*2.,q.y*6.-t*4.5));x+=(n-.5)*1.1*q.y+sin(t*1.7+s)*.12*q.y;
      float w=(1.-q.y)*.86*smoothstep(-.02,.16,q.y)+.04;float body=smoothstep(w,w*.25,abs(x))*smoothstep(1.,.35,q.y+(n2-.5)*.5+(n-.5)*.7);float core=smoothstep(.35,1.,body);
      vec3 c=mix(vec3(1.5,.22,.03),vec3(2.6,.95,.18),smoothstep(.1,.75,body));c=mix(c,vec3(3.2,2.,.8),core*smoothstep(.75,.1,q.y));gl_FragColor=vec4(c*body*k,1.);}` }));
  m.frustumCulled = false; m.renderOrder = 6; return m;
}
