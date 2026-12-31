// The bay: a height field sampled once into a grid. Gameplay and rendering both read the grid,
// so feet always meet the ground that is drawn. x runs east, z runs south, y is up, sea level is 0.
import { smooth, lerp, fbm, clamp } from './util.js';

export const GRID = { x0: -520, z0: -460, size: 1040, n: 260 };
const CELL = GRID.size / GRID.n;

// Level ground for the places that matter.
export const PLACES = {
  start:   { x: -238, z: 8 },
  village: { x: -130, z: -34, r: 46, f: 30, h: 2.8, name: 'Isohama village' },
  shrine:  { x: -226, z: -104, r: 15, f: 26, h: 13, name: 'Hill shrine' },
  sakuma:  { x: -38, z: -112, r: 13, f: 20, h: 9.5, name: 'Oil merchant\u2019s camp' },
  tea:     { x: -72, z: -70, r: 9, f: 16, h: 6.4, name: 'Roadside teahouse' },
  castle:  { x: 70, z: -170, r: 62, f: 44, h: 15, name: 'Kurosaki castle' },
  camp:    { x: 240, z: -34, r: 24, f: 26, h: 6, name: 'Watch camp' },
  mission: { x: 190, z: 306, r: 44, f: 22, h: 3.6, name: 'Mission island' },
};
export const ISLANDS = [
  { x: 190, z: 306, r: 78, hill: 7 },
  { x: -60, z: 250, r: 34, hill: 15 },
  { x: -215, z: 330, r: 46, hill: 22 },
  { x: 40, z: 420, r: 26, hill: 11 },
  { x: 350, z: 380, r: 30, hill: 16 },
];
export const ROADS = [
  [[-130, 6], [-130, -40], [-104, -60], [-72, -63], [-38, -84], [10, -88], [70, -96], [70, -124]],
  [[-130, -40], [-160, -52], [-200, -78], [-226, -92]],
  [[-38, -84], [-38, -104]],
  [[70, -96], [130, -84], [190, -56], [226, -40]],
  [[190, 236], [190, 300], [215, 316]],
];

const profile = (d) => (d < 0 ? Math.max(-15, d * 0.17) : Math.min(1.7, d * 0.1));

function raw(x, z) {
  const ax = Math.abs(x + 10);
  const coast = 14 + 200 * smooth(215, 440, ax) + (fbm(x * 0.012 + 5, 3.1, 3) - 0.5) * 40;
  const d = coast - z + (fbm(x * 0.03, z * 0.03, 3) - 0.5) * 14;
  let h = profile(d);
  if (d > 14) {
    const n = fbm(x * 0.0095 + 40, z * 0.0095 + 9, 4);
    h += smooth(14, 60, d) * 1.6 + Math.pow(n, 1.6) * 44 * smooth(24, 200, d);
    h += smooth(250, 450, -z) * 74 * (0.45 + fbm(x * 0.015, z * 0.015, 4));
    h += smooth(400, 520, ax) * 46 * (0.4 + fbm(x * 0.02 + 9, z * 0.02, 3));
  }
  let shore = d;
  for (const i of ISLANDS) {
    const di = i.r - Math.hypot(x - i.x, z - i.z) + (fbm(x * 0.045 + i.x, z * 0.045, 3) - 0.5) * 20;
    let hi = profile(di);
    if (di > 10) hi += smooth(10, i.r * 0.9, di) * i.hill * (0.6 + 0.8 * fbm(x * 0.05, z * 0.05, 3));
    if (hi > h) { h = hi; shore = di; }
  }
  // the bay's two arms run down into the sea before the map ends
  const arm = smooth(516, 462, Math.abs(x) + (fbm(z * 0.02, 7.7, 3) - 0.5) * 44); if (arm < 1) h = h * arm - 9 * (1 - arm);
  for (const k in PLACES) {
    const p = PLACES[k];
    if (!p.r) continue;
    const w = (1 - smooth(p.r, p.r + p.f, Math.hypot(x - p.x, z - p.z))) * smooth(3, 17, shore);
    if (w > 0) h = lerp(h, p.h, w);
  }
  return h;
}

const N = GRID.n + 1;
export const heights = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) heights[j * N + i] = raw(GRID.x0 + i * CELL, GRID.z0 + j * CELL);

// Exact height of the drawn triangle under (x, z).
export function height(x, z) {
  const gx = clamp((x - GRID.x0) / CELL, 0, GRID.n - 0.001), gz = clamp((z - GRID.z0) / CELL, 0, GRID.n - 0.001);
  const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, k = j * N + i;
  const a = heights[k], b = heights[k + 1], c = heights[k + N], d = heights[k + N + 1];
  return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}
export function slope(x, z) {
  return Math.hypot(height(x + 1.5, z) - height(x - 1.5, z), height(x, z + 1.5) - height(x, z - 1.5)) / 3;
}
export function roadDist(x, z) {
  let best = 1e9;
  for (const line of ROADS) for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1], dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}
// Walk from a point on land in direction dz until the sea bed drops below `depth`.
export function shoreFrom(x, z, dz, depth = 0) {
  for (let i = 0; i < 400; i++, z += dz) if (height(x, z) < depth) return z;
  return z;
}
export const waveAt = (x, z, t) =>
  0.28 * Math.sin(x * 0.06 + t * 0.9) + 0.22 * Math.sin(z * 0.08 - t * 1.1 + x * 0.03) + 0.12 * Math.sin((x + z) * 0.17 + t * 1.7);
