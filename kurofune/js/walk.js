// How people move. The poses are recordings of real walking and running (gait.js); this blends them by speed,
// plants each foot where it lands, bends the legs to the ground underneath, and leans the body into turns.
import * as THREE from '../vendor/three.module.min.js';
import GAIT from './gait.js';
import MOVES from './moves.js';
import { angDiff, clamp, damp, lerp, smooth } from './util.js';

const N = GAIT.n, B = GAIT.bones, W = B * 4 + 3, CLIPS = GAIT.clips, SCALE = 1 / 16000;
const read = (text) => { const s = atob(text), z = new Uint8Array(s.length); for (let i = 0; i < z.length; i++) z[i] = s.charCodeAt(i); const v = new DataView(z.buffer), f = new Float32Array(z.length / 2); for (let i = 0; i < f.length; i++) f[i] = v.getInt16(i * 2, true) * SCALE; return f; };
const RAW = read(GAIT.data), ACTS = read(MOVES.data);
const Q = (x = 0, y = 0, z = 0, w = 1) => new THREE.Quaternion(x, y, z, w), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
export const ROOT = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4, ARM = 7, FORE = 9, HAND = 11, THIGH = 13, CALF = 15, FOOT = 17, TOE = 20;
export const BALL = 0.11; // from the ankle forward to where the toes bend

// ---- which recordings, and how much of each. u is speed in leg lengths a second.
export function choose(u) {
  if (u <= CLIPS[0].v) return [0, 0, 0]; const last = CLIPS.length - 1; if (u >= CLIPS[last].v) return [last, last, 0];
  let i = 0; while (u >= CLIPS[i + 1].v) i++; let t = (u - CLIPS[i].v) / (CLIPS[i + 1].v - CLIPS[i].v); if (CLIPS[i].v < 2 && CLIPS[i + 1].v > 2) t = smooth(0.3, 0.7, t); // nobody half walks and half runs
  return [i, i + 1, t];
}
const between = (x) => { const i = Math.min(Math.floor(x), CLIPS.length - 1); return [i, Math.min(i + 1, CLIPS.length - 1), x - i]; };
export const stride = ([i, j, t], u) => lerp(CLIPS[i].s, CLIPS[j].s, t) * (u < CLIPS[0].v ? lerp(0.55, 1, clamp(u / CLIPS[0].v)) : 1);
const down = (clip, foot, p) => { const [a, b] = CLIPS[clip].on[foot], f = p * N; return a < b ? f >= a && f < b : f >= a || f < b; };

const qa = Q(), qb = Q(), qc = Q(), qd = Q(), pose = Array.from({ length: B }, () => Q()), hips = V();
const at = (o, i, q) => q.set(RAW[o + i * 4], RAW[o + i * 4 + 1], RAW[o + i * 4 + 2], RAW[o + i * 4 + 3]);
function near(a, b, t) { const s = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -t : t, k = 1 - t; a.set(a.x * k + b.x * s, a.y * k + b.y * s, a.z * k + b.z * s, a.w * k + b.w * s).normalize(); return a; }
export function sample([ci, cj, t], p) { // fills pose[] and hips
  const f = (((p % 1) + 1) % 1) * N, f0 = Math.floor(f) % N, f1 = (f0 + 1) % N, u = f - Math.floor(f), a0 = (ci * N + f0) * W, a1 = (ci * N + f1) * W, b0 = (cj * N + f0) * W, b1 = (cj * N + f1) * W;
  for (let i = 0; i < B; i++) { near(at(a0, i, pose[i]), at(a1, i, qa), u); if (t > 0) near(pose[i], near(at(b0, i, qb), at(b1, i, qa), u), t); }
  const h = (k) => lerp(lerp(RAW[a0 + B * 4 + k], RAW[a1 + B * 4 + k], u), lerp(RAW[b0 + B * 4 + k], RAW[b1 + B * 4 + k], u), t); hips.set(h(0), h(1), h(2)); return pose;
}

// ---- moves done once: a guard, two cuts and a lunge, falling, getting up. f counts recorded poses.
const act = Array.from({ length: B }, () => Q()), actHips = V(), ready = Array.from({ length: B }, () => Q()), readyHips = V();
export const clipLength = (name) => MOVES.clips[name].n;
function recorded(name, f, out, h) {
  const c = MOVES.clips[name], x = clamp(f, 0, c.n - 1), i = Math.floor(x), j = Math.min(i + 1, c.n - 1), u = x - i, a = (c.at + i) * W, b = (c.at + j) * W, q = (o, k, t) => t.set(ACTS[o + k * 4], ACTS[o + k * 4 + 1], ACTS[o + k * 4 + 2], ACTS[o + k * 4 + 3]);
  for (let k = 0; k < B; k++) near(q(a, k, out[k]), q(b, k, qa), u); h.set(lerp(ACTS[a + B * 4], ACTS[b + B * 4], u), lerp(ACTS[a + B * 4 + 1], ACTS[b + B * 4 + 1], u), lerp(ACTS[a + B * 4 + 2], ACTS[b + B * 4 + 2], u)); return c.on.map((o) => o[Math.round(x)] === '1');
}
recorded('ready', 2, ready, readyHips);

// ---- standing: the weight on one leg, then the other
const turn = (x, y = 0, z = 0) => Q().setFromEuler(new THREE.Euler(x, y, z));
const STAND = [0, 1].map((easy) => { const R = Array.from({ length: B }, () => Q()); for (const i of [0, 1]) { const m = i ? -1 : 1, e = i === easy ? 1 : 0; // the easy leg is a little forward, bent and turned out
  R[THIGH + i] = turn(-0.02 - e * 0.13, m * (0.05 + e * 0.16), m * -0.055); R[CALF + i] = turn(0.05 + e * 0.17); R[FOOT + i] = turn(-0.03 - e * 0.04, m * 0.05, m * 0.055); R[ARM + i] = turn(0.03 - e * 0.05, 0, m * -0.07); R[FORE + i] = turn(-0.2 - e * 0.12); }
  const m = easy ? 1 : -1; R[ROOT] = turn(0, m * -0.05, m * 0.03); R[SPINE] = turn(0.02, m * 0.02, m * -0.03); R[CHEST] = turn(0.01, m * 0.03, m * -0.012); R[HEAD] = turn(0.02, 0, m * 0.012); return R; });

const off = (J, a, b) => V(J[a][0] - J[b][0], J[a][1] - J[b][1], J[a][2] - J[b][2]);
export function limbs(J) { // the lengths a leg is solved with, and how far each arm is posed away from hanging: folded, on a sword, round a spear
  return [0, 1].map((i) => ({ hip: off(J, THIGH + i, ROOT), thigh: off(J, CALF + i, THIGH + i), calf: off(J, FOOT + i, CALF + i), sole: J[FOOT + i][1], a: off(J, CALF + i, THIGH + i).length(), b: off(J, FOOT + i, CALF + i).length(), up: off(J, FORE + i, ARM + i).normalize(), low: off(J, HAND + i, FORE + i).normalize(), busy: smooth(0.2, 0.6, off(J, HAND + i, FORE + i).normalize().angleTo(V(i ? -0.12 : 0.12, -0.95, 0.3).normalize())) }));
}
const HANG = [0, 1].map((i) => [V(i ? -0.273 : 0.273, -0.96, 0).normalize(), V(i ? -0.121 : 0.121, -0.948, 0.302).normalize()]); // how the arms hung on the figure the moves were fitted to
const newFoot = () => ({ x: 0, z: 0, px: 0, pz: 0, held: false, g: 0, tilt: 0, press: 0 });
const root = Q(), gt = Q(), gc = Q(), gf = Q(), lean = Q(), H = V(), K = V(), A = V(), T = V(), D = V(), E = V(), F = V(), ball = V(), heel = V();

export class Gait {
  constructor(k) { this.k = k; this.leg = k.thigh + k.calf; this.limb = k.limb; this.p = Math.random(); this.feet = [newFoot(), newFoot()]; this.w = 0; this.wa = 0; this.ry = null; this.spin = 0; this.v = 0; this.push = 0; this.drop = 0; this.beat = Math.random() * 9; this.stand = STAND[Math.random() < 0.5 ? 0 : 1]; }
  // who: { x, y, z, ry, bones, crouch, swim, down }. opt: reach (robes shorten the stride), ground(x, z) or null, fine (feet tilt to the slope),
  // stance (0 to 1: on guard), head (which way he is going, when that is not the way he faces),
  // act: { clip, f, k (how much of it), full (nothing but the recording: falling, sitting), lift: [left, right] (feet stepping in) }
  move(who, v, dt, opt) {
    const { k, leg, limb, feet, stand: REST } = this, b = who.bones, c = who.crouch, reach = opt.reach * (1 - c * 0.22), u = v / leg, want = choose(u), A_ = opt.act && opt.act.k > 0.001 ? opt.act : null, kA = A_ ? A_.k : 0, full = A_?.full ? kA : 0, kS = opt.stance || 0, kB = Math.max(kA, kS), loose = (1 - who.swim) * (1 - who.down) * (1 - full);
    if (this.ry === null || !dt) { this.ry = who.ry; this.v = v; this.at = want[0] + want[2]; this.w = this.wa = clamp(u / 0.55); }
    this.at += clamp(damp(this.at, want[0] + want[2], 9, dt) - this.at, -8 * dt, 8 * dt); const set = between(this.at); // change gait over a step or so, never between two frames
    const yaw = dt ? angDiff(this.ry, who.ry) / dt : 0; this.ry = who.ry; this.spin = damp(this.spin, clamp(yaw, -9, 9), 9, dt); this.push = damp(this.push, dt ? clamp((v - this.v) / dt, -14, 14) : 0, 7, dt); this.v = v; this.beat += dt;
    const w = (this.w = damp(this.w, clamp(u / 0.55) * (1 - who.swim), 14, dt)), wa = (this.wa = damp(this.wa, w, 7, dt)), pivot = clamp(Math.abs(this.spin) / 1.6) * (1 - w); // stepping round on the spot
    const aside = opt.head === undefined ? 0 : angDiff(who.ry, opt.head); if (Math.abs(aside) > (this.back ? 1.45 : 1.85)) this.back = true; else this.back = false; // sideways and backward steps: the legs go one way, the chest another
    this.aside = damp(this.aside || 0, this.back ? angDiff(Math.PI, aside) : aside, 10, dt); const skew = this.aside * w * (1 - full), planted = A_ ? recorded(A_.clip, A_.f, act, actHips) : null;
    if (v > 0.03) this.p += ((this.back ? -1 : 1) * dt * v) / (stride(set, u) * leg * reach); else if (pivot > 0.1) this.p += dt * 1.1 * pivot; this.p = ((this.p % 1) + 1) % 1;
    sample(set, this.p); const run = clamp((u - 2.2) / 0.8);

    // legs and hips: from the recording, eased toward standing as speed falls away
    const sway = Math.sin(this.beat * 0.55) * (1 - w) * (1 - c), idle = Math.sin(this.beat * 1.7);
    for (let i = 0; i < B; i++) {
      const q = b[i].quaternion, arm = i >= ARM && i < HAND + 2, busy = arm ? limb[(i - ARM) & 1].busy : 0; if (i >= THIGH && reach < 1) near(pose[i], REST[i], (1 - reach) * 0.85);
      if (arm) q.copy(REST[i]).slerp(qd.identity(), busy); else { q.copy(REST[i]); if (kS) near(q, ready[i], kS); if (kA) near(q, act[i], kA); }
      near(q, pose[i], (arm ? wa * (1 - busy * 0.85) : i < THIGH ? w * (1 - kB * 0.8) : w) * (1 - full)); // arms settle after the legs, and a fighter's chest stays his own
    }
    if (full) for (let i = 0; i < 2; i++) { // arms from the recording, whatever this figure was posed holding
      const L = limb[i], u = b[ARM + i].quaternion, l = b[FORE + i].quaternion; qa.copy(act[ARM + i]); qb.setFromUnitVectors(L.up, HANG[i][0]); gt.copy(qa).multiply(qb); qb.copy(qa).multiply(act[FORE + i]); qc.setFromUnitVectors(L.low, HANG[i][1]); gc.copy(qb).multiply(qc);
      near(u, gt, full); qa.copy(gt).invert().multiply(gc); near(l, qa, full); near(b[HAND + i].quaternion, act[HAND + i], full);
    }
    if (skew) { qa.setFromAxisAngle(Y, skew * 0.55); b[ROOT].quaternion.premultiply(qa); qa.setFromAxisAngle(Y, skew * 0.45); b[THIGH].quaternion.premultiply(qa); b[THIGH + 1].quaternion.premultiply(qa); qa.setFromAxisAngle(Y, skew * -0.3); b[SPINE].quaternion.premultiply(qa); qa.setFromAxisAngle(Y, skew * -0.25); b[CHEST].quaternion.premultiply(qa); }
    hips.multiplyScalar(leg); hips.y += limb[0].sole - 0.073; hips.x *= reach; const up = k.J[ROOT][1] - 0.012; H.set(sway * 0.022, up, 0); if (kS) H.lerp(K.copy(readyHips).multiplyScalar(leg), kS); if (kA) H.lerp(K.copy(actHips).multiplyScalar(leg), kA); hips.lerpVectors(H, hips, w * (1 - full)); if (kB && !full) hips.y = Math.min(hips.y, up);
    lean.setFromAxisAngle(Z, clamp(-this.spin * v * 0.012, -0.16, 0.16)); qa.setFromAxisAngle(X, (clamp(this.push * 0.012, -0.12, 0.12) * Math.cos(aside) + c * 0.2) * (1 - full)); lean.multiply(qa); root.copy(lean).multiply(b[ROOT].quaternion); qa.setFromAxisAngle(Z, -sway * 0.03); root.multiply(qa);
    const drop = c * leg * 0.27 * (1 - full); let low = 0;

    // where each foot wants to be, then where the ground and the last step say it must be
    const s = Math.sin(who.ry), o = Math.cos(who.ry), goal = this.goal ??= [V(), V()], sole = this.sole ??= [Q(), Q()], bend = this.bend ??= [0, 0];
    for (let i = 0; i < 2; i++) {
      const L = limb[i], f = feet[i]; qb.copy(b[ROOT].quaternion); H.copy(L.hip).applyQuaternion(qb).add(hips); gt.copy(qb).multiply(b[THIGH + i].quaternion); K.copy(L.thigh).applyQuaternion(gt).add(H); gc.copy(gt).multiply(b[CALF + i].quaternion); A.copy(L.calf).applyQuaternion(gc).add(K); gf.copy(gc).multiply(b[FOOT + i].quaternion);
      ball.set(0, -L.sole, BALL).applyQuaternion(gf).add(A); heel.set(0, -L.sole, -0.05).applyQuaternion(gf).add(A); const under = Math.min(ball.y, heel.y), lift = A_?.lift ? A_.lift[i] * kA : 0, stand = lift > 0.004 ? false : w < 0.3 ? pivot < 0.25 && (!planted || kA < 0.5 || planted[i]) : down(set[2] < 0.5 ? set[0] : set[1], i, this.p);
      if (lift) A.y += lift; if (pivot > 0.1 && w < 0.3) A.y += pivot * 0.05 * Math.max(0, Math.sin((this.p + i * 0.5) * Math.PI * 2)); // small steps while turning
      f.press = damp(f.press, stand ? 1 : 0, stand ? 22 : 14, dt); A.y -= clamp(under, -0.06, 0.05) * f.press; const clear = w * (0.012 + (1 - reach) * 0.05); if (under < clear) A.y += (clear - under) * (1 - f.press); // soles meet the ground, and a swinging foot clears it
      const wx = who.x + ball.x * o + ball.z * s, wz = who.z - ball.x * s + ball.z * o, jump = Math.hypot(wx - f.px, wz - f.pz);
      if (opt.ground && dt && loose > 0.9) {
        if (stand && f.held && jump < 0.6) { f.x += f.px - wx; f.z += f.pz - wz; const r = Math.hypot(f.x, f.z), max = lerp(0.2, 0.3, run); if (r > max) { f.x *= max / r; f.z *= max / r; } } else { const e = Math.exp(-11 * dt); f.x *= e; f.z *= e; } f.held = stand; f.px = wx; f.pz = wz;
        let high = opt.ground(wx + f.x, wz + f.z); if (opt.fine && !stand && v > 0.3) high = Math.max(high, opt.ground(wx + s * 0.3, wz + o * 0.3)); // a foot in the air sees the step coming
        const gy = clamp(high - who.y, -0.32, 0.36); f.g = damp(f.g, gy, 16, dt); if (opt.fine) { const h = opt.ground(wx + f.x - s * 0.2, wz + f.z - o * 0.2) - who.y; f.tilt = damp(f.tilt, Math.abs(gy - h) < 0.14 ? clamp(Math.atan2(gy - h, 0.2), -0.5, 0.5) : 0, 14, dt); }
      } else { f.held = false; f.x = f.z = 0; f.px = wx; f.pz = wz; f.g = damp(f.g, 0, 10, dt); f.tilt = damp(f.tilt, 0, 10, dt); }
      A.x += f.x * o - f.z * s; A.z += f.x * s + f.z * o; A.y += f.g; low = Math.min(low, f.g); goal[i].copy(A);
      E.set(0, 0, 1).applyQuaternion(gf); const pitch = Math.asin(clamp(-E.y, -1, 1)), low2 = clamp(1.2 - Math.max(0, under) * 9); bend[i] = clamp(pitch - 0.05, 0, 0.95) * low2 * loose; if (f.tilt) { qa.setFromAxisAngle(X, -f.tilt * Math.max(f.press, 0.3)); gf.premultiply(qa); } sole[i].copy(gf);
    }
    this.drop = damp(this.drop, Math.max(low, -0.3), 12, dt);

    // bend the knees until each ankle arrives
    H.copy(hips); H.y -= drop - this.drop; b[ROOT].position.copy(H); b[ROOT].quaternion.copy(root); F.copy(H);
    if (loose > 0.02) for (let i = 0; i < 2; i++) {
      const L = limb[i]; H.copy(L.hip).applyQuaternion(root).add(F); gt.copy(root).multiply(b[THIGH + i].quaternion); K.copy(L.thigh).applyQuaternion(gt).add(H); gc.copy(gt).multiply(b[CALF + i].quaternion); A.copy(L.calf).applyQuaternion(gc).add(K);
      D.subVectors(goal[i], H); const full = L.a + L.b, d = clamp(D.length(), full * 0.4, full * 0.997), ang = (x) => Math.acos(clamp((L.a * L.a + L.b * L.b - x * x) / (2 * L.a * L.b), -1, 1)); E.copy(X).applyQuaternion(gt);
      qa.setFromAxisAngle(E, ang(Math.min(A.distanceTo(H), full * 0.9999)) - ang(d)); A.sub(K).applyQuaternion(qa).add(K); T.subVectors(A, H).normalize(); D.normalize(); qc.setFromUnitVectors(T, D); // fold, then swing the whole leg
      if (loose < 1) { qa.slerp(qd.identity(), 1 - loose); qc.slerp(qd.identity(), 1 - loose); }
      gc.premultiply(qa).premultiply(qc); gt.premultiply(qc); b[THIGH + i].quaternion.copy(qb.copy(root).invert()).multiply(gt); b[CALF + i].quaternion.copy(qb.copy(gt).invert()).multiply(gc); qb.copy(gc).invert().multiply(sole[i]); b[FOOT + i].quaternion.slerp(qb, loose);
      b[TOE + i].quaternion.setFromAxisAngle(X, -bend[i]);
    }
    return { w, run, idle, sway };
  }
}

// ---- a joint at the ball of the foot, added to every figure as it loads
export function addToes(J, P, si, sw) {
  for (let i = 0; i < 2; i++) J.push([J[FOOT + i][0] + (i ? -0.012 : 0.012), 0.012, J[FOOT + i][2] + BALL]);
  for (let v = 0; v < P.length / 3; v++) for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) if (si[v * 4 + j] === FOOT + i && sw[v * 4 + j]) {
    const t = smooth(-0.022, 0.03, P[v * 3 + 2] - (J[FOOT + i][2] + BALL)), move = Math.round(sw[v * 4 + j] * t); if (!move) continue; let s = 0; for (let q = 1; q < 4; q++) if (sw[v * 4 + q] < sw[v * 4 + s]) s = q; if (s === j || sw[v * 4 + s]) continue; sw[v * 4 + j] -= move; sw[v * 4 + s] = move; si[v * 4 + s] = TOE + i; break;
  }
}
