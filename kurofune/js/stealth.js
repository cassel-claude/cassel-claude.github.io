// What a watchman can perceive. Pure numbers in, numbers out, so the rules can be tested.
import { angDiff, clamp } from './util.js';

export function sightRange({ night, crouch, disguise, carryingAlarm }) {
  let r = 24 - 9 * night;
  if (crouch) r *= 0.6;
  if (disguise && !carryingAlarm) r *= 0.62;
  return r;
}
// Returns how fast suspicion rises, per second. 0 means unseen.
export function noticeRate({ dx, dz, facing, night = 0, crouch = false, hidden = false, disguise = false, alarm = false, blocked = false }) {
  const d = Math.hypot(dx, dz);
  if (blocked) return 0;
  if (hidden && d > 1.8) return 0;
  const range = sightRange({ night, crouch, disguise, carryingAlarm: alarm });
  if (d > range) return 0;
  const off = Math.abs(angDiff(facing, Math.atan2(dx, dz)));
  if (off > (alarm ? 1.5 : 0.95) && d > 1.6) return 0;
  const near = 1 - d / range, centre = clamp(1.25 - off * 0.55, 0.5, 1.1);
  return (0.25 + 2.3 * near * near) * centre * (disguise ? 0.7 : 1);
}
export const noiseRadius = ({ speed, crouch }) => (crouch ? 0 : speed > 4 ? 10 : speed > 0.5 ? 2.6 : 0);
