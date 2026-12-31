// Everything but the voices is synthesised: surf, wind, plucked strings on a Japanese scale, drums, guns.
let ac, master, voices, sea, windG, music = 0, nextNote = 0, step = 0;
const IN = [0, 1, 5, 7, 8, 12, 13, 17]; // the "in" scale: semitones above the root
export function startAudio() {
  if (ac) { ac.resume(); return; }
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
  ac = new C(); master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination); voices = ac.createGain(); voices.connect(ac.destination);
  const buf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate), d = buf.getChannelData(0); let b = 0;
  for (let i = 0; i < d.length; i++) { b = (b + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = b * 3.2; }
  const bed = (f, type) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; const q = ac.createBiquadFilter(); q.type = type; q.frequency.value = f; const g = ac.createGain(); g.gain.value = 0; s.connect(q).connect(g).connect(master); s.start(); return g; };
  sea = bed(420, 'lowpass'); windG = bed(900, 'bandpass');
}
// The voices have their own way out, and the rest of the world drops back while someone is speaking.
export const voiceOut = () => (ac && ac.state === 'running' ? { ac, out: voices } : null);
export function duck(yes) { if (ac) master.gain.setTargetAtTime(yes ? 0.3 : 0.55, ac.currentTime, yes ? 0.08 : 0.35); }
const env = (g, t, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
function pluck(semi, t, vol = 0.16) {
  const f = 146.8 * Math.pow(2, semi / 12);
  for (const [m, v, d] of [[1, 1, 1.7], [2.003, 0.45, 0.8], [3.01, 0.2, 0.4]]) { const o = ac.createOscillator(), g = ac.createGain(); o.type = m === 1 ? 'triangle' : 'sine'; o.frequency.setValueAtTime(f * m * 1.012, t); o.frequency.exponentialRampToValueAtTime(f * m, t + 0.06); env(g, t, 0.004, vol * v, d); o.connect(g).connect(master); o.start(t); o.stop(t + d + 0.1); }
}
function noiseHit(t, freq, vol, dur, type = 'lowpass') { const n = ac.sampleRate * dur | 0, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.5); const s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; q.type = type; q.frequency.value = freq; g.gain.value = vol; s.connect(q).connect(g).connect(master); s.start(t); }
const ring = (t, f, v, d) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f; env(g, t, 0.002, v, d); o.connect(g).connect(master); o.start(t); o.stop(t + d + 0.05); };
const knock = (t, f, v, d) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + d); env(g, t, 0.001, v, d); o.connect(g).connect(master); o.start(t); o.stop(t + d + 0.05); };
function sweep(t, f0, f1, vol, dur) { const n = (ac.sampleRate * dur) | 0, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / n) * Math.PI) ** 2; const s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; q.type = 'bandpass'; q.Q.value = 1.4; q.frequency.setValueAtTime(f0, t); q.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.value = vol * 3; s.connect(q).connect(g).connect(master); s.start(t); }
export function sfx(name) {
  if (!ac || ac.state !== 'running') return; const t = ac.currentTime;
  const drum = (dt, f, v) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(f * 1.8, t + dt); o.frequency.exponentialRampToValueAtTime(f, t + dt + 0.09); env(g, t + dt, 0.004, v, 0.55); o.connect(g).connect(master); o.start(t + dt); o.stop(t + dt + 0.7); noiseHit(t + dt, 900, v * 0.3, 0.06); };
  ({ learn: () => { pluck(12, t, 0.12); pluck(17, t + 0.09, 0.12); pluck(20, t + 0.18, 0.12); }, turn: () => pluck(5, t, 0.08), alarm: () => { drum(0, 62, 0.8); drum(0.16, 62, 0.6); drum(0.34, 58, 0.9); }, hail: () => drum(0, 84, 0.5),
    chapter: () => { drum(0, 52, 0.9); drum(0.7, 52, 0.55); }, step: () => noiseHit(t, 700, 0.05, 0.07), pebble: () => noiseHit(t, 2600, 0.2, 0.05, 'bandpass'), hit: () => { noiseHit(t, 500, 0.6, 0.15); drum(0, 90, 0.5); }, cannon: () => { noiseHit(t, 380, 1.3, 0.8); drum(0, 42, 1); }, splash: () => noiseHit(t, 1300, 0.35, 0.45), arrows: () => { for (let i = 0; i < 4; i++) noiseHit(t + i * 0.05, 3200, 0.12, 0.12, 'bandpass'); }, thunder: () => noiseHit(t, 160, 1.6, 2.4), choke: () => noiseHit(t, 420, 0.25, 0.4),
    whoosh: () => sweep(t, 500, 1900, 0.16, 0.2), clack: () => { knock(t, 640, 0.5, 0.07); knock(t, 1130, 0.3, 0.05); noiseHit(t, 2400, 0.35, 0.05, 'bandpass'); }, thud: () => { noiseHit(t, 320, 0.8, 0.13); knock(t, 120, 0.5, 0.12); }, cut: () => { sweep(t, 3200, 900, 0.22, 0.12); noiseHit(t + 0.02, 420, 0.7, 0.16); },
    clang: () => { for (const [f, v, d] of [[2130, 0.12, 0.5], [3170, 0.09, 0.42], [4710, 0.06, 0.3], [6240, 0.035, 0.2]]) ring(t, f * (0.97 + Math.random() * 0.06), v, d); noiseHit(t, 5200, 0.3, 0.04, 'highpass'); }, draw: () => { sweep(t, 2600, 5200, 0.1, 0.22); ring(t + 0.16, 3900, 0.025, 0.3); }, ready: () => sweep(t, 260, 620, 0.12, 0.3), ram: () => { for (const q of [0.5, 0.95, 1.4, 2.6]) { knock(t + q, 900, 0.09, 0.04); noiseHit(t + q, 1800, 0.08, 0.06, 'bandpass'); } },
    shot: () => { noiseHit(t, 900, 1.5, 0.12); noiseHit(t, 260, 1.4, 0.55); drum(0, 48, 0.9); noiseHit(t + 0.35, 500, 0.22, 1.1); }, guns: () => { for (let i = 0; i < 7; i++) noiseHit(t + Math.random() * 0.45, 1100, 0.32, 0.18); } }[name] || (() => {}))();
}
export function tickAudio(dt, { surf, wind, tension, quiet }) {
  if (!ac || ac.state !== 'running') return; const t = ac.currentTime;
  sea.gain.setTargetAtTime(surf, t, 0.6); windG.gain.setTargetAtTime(wind, t, 0.8); music += dt;
  if (quiet || music < nextNote) return;
  if (tension > 0.5) { sfx.drumT = 1; noiseHit(t, 160, 0.32, 0.22); nextNote = music + 0.42; return; }
  const walk = [0, 2, 3, 4, 3, 2, 1, 0, 5, 4, 3, 1, 2, 0]; const n = IN[walk[step % walk.length]]; step += Math.random() < 0.2 ? 2 : 1;
  pluck(n, t, 0.07); if (Math.random() < 0.3) pluck(n - 12, t, 0.05); nextNote = music + (Math.random() < 0.25 ? 3.6 : 0.9 + Math.random() * 0.9);
}
