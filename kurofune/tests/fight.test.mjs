// Run with: node --test kurofune/tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Brain, CHAIN, FOES, MOVE, ORDER, POISE, TIMED, WEAPONS, blow, faces, frameAt, lands, mendTime, parry, pressesOn, strengthMax } from '../js/fight.js';
import MOVES from '../js/moves.js';
import { ASK, FOUND, WRECK } from '../js/jobs.js';
import { WORDS, wordsIn } from '../js/language.js';
import { height } from '../js/terrain.js';

const still = (v) => () => v; // luck that always falls the same way
test('a blow reaches what is in front of it and nothing else', () => {
  const at = (o) => lands({ dx: 0, dz: 1.8, facing: 0, reach: WEAPONS.staff.reach, ...o });
  assert.ok(at({})); assert.equal(at({ dz: 3 }), false); assert.equal(at({ facing: Math.PI }), false); assert.equal(at({ dy: 2.5 }), false); assert.ok(at({ dx: 1, dz: 1.6 })); assert.equal(at({ dx: 1.8, dz: 0.2 }), false);
  assert.ok(faces(0, 0.5, 1)); assert.equal(faces(0, 0, -1), false);
});
test('the staff takes more blows than the sword, and nobody survives a pistol ball', () => {
  const count = (dmg, who) => { let left = FOES[who].tough, n = 0; while (left > 0) { left = blow({ dmg, tough: left }).left; n++; } return n; };
  for (const k of ['guard', 'ronin', 'captain']) assert.ok(count(WEAPONS.staff.dmg, k) > count(WEAPONS.sword.dmg, k), k);
  assert.equal(count(WEAPONS.pistol.dmg, 'guard'), 1); assert.ok(count(WEAPONS.sword.dmg, 'captain') > count(WEAPONS.sword.dmg, 'guard')); assert.deepEqual(ORDER, Object.keys(WEAPONS));
});
test('a raised guard stops a common blow, a heavy one breaks it, and an unaware man simply falls', () => {
  assert.equal(blow({ dmg: 3, tough: 6, guarding: true }).kind, 'blocked'); assert.equal(blow({ dmg: 3, tough: 6, guarding: true, heavy: true }).kind, 'broken');
  assert.equal(blow({ dmg: 1, tough: 99, unaware: true }).kind, 'felled'); assert.ok(blow({ dmg: 2, tough: 9, open: true }).left < blow({ dmg: 2, tough: 9 }).left);
});
test('holding a guard for ever does not work, and good timing is worth more', () => {
  let p = POISE, n = 0; for (;;) { const r = parry(p, 1); n++; if (r.kind === 'broken') break; p = r.poise; } assert.equal(n, POISE);
  assert.equal(parry(1, TIMED / 2).kind, 'timed'); assert.ok(parry(3, TIMED / 2).reel > parry(3, 1).reel);
});
test('every blow in the rules has a recording long enough to show it', () => {
  for (const set of Object.values(MOVE)) for (const [name, m] of Object.entries(set)) {
    const c = MOVES.clips[name]; assert.ok(c, name); assert.ok(m.at.at(-1)[1] <= c.n, `${name} runs past its ${c.n} poses`); assert.ok(m.hit < m.next && m.next <= m.end, name); for (let i = 1; i < m.at.length; i++) assert.ok(m.at[i][0] > m.at[i - 1][0] && m.at[i][1] >= m.at[i - 1][1], name);
    assert.ok(frameAt(m, 0) <= frameAt(m, m.hit) && frameAt(m, 99) === m.at.at(-1)[1]);
  }
  for (const n of CHAIN) assert.ok(MOVE.foe[n].hit > MOVE.player[n].hit * 1.8, `${n}: you have time to see it coming`);
});
test('an opponent closes in, strikes when it is his turn, and only then', () => {
  for (const kind of Object.keys(FOES)) {
    const run = (turn) => { const b = new Brain(kind, still(0.5)); let d = 6, hits = 0; for (let t = 0; t < 8; t += 1 / 60) { const o = b.update(1 / 60, { d, turn }); d = Math.max(0.8, d - (o.go > 0 ? o.go * 2.7 : o.go * 1.7) / 60); hits += o.hit; } return { d, hits }; };
    const a = run(true), w = run(false); assert.ok(a.hits >= 2, `${kind} struck ${a.hits} times`); assert.ok(a.d < FOES[kind].reach + 0.2, `${kind} stands ${a.d}`); assert.equal(w.hits, 0); assert.ok(w.d > a.d, `${kind} waits further off`);
  }
});
test('a man who has been hit covers himself, answers a stopped blow, and cannot when thrown off balance', () => {
  const b = new Brain('guard', still(0.4)); assert.equal(b.covers(), false); b.reel(0.4); b.reel(0.4); assert.equal(b.covers(), true); assert.equal(b.state, 'guard');
  b.stopped(); let struck = false; for (let i = 0; i < 40; i++) struck ||= b.update(1 / 60, { d: 1.8, turn: true }).began; assert.ok(struck);
  b.reel(1.5, true); for (let i = 0; i < 60; i++) b.update(1 / 60, { d: 1.8, turn: true, coming: i % 20 > 10 }); assert.equal(b.state, 'reel');
  const c = new Brain('guard', still(0.4)); c.begin('lunge'); assert.equal(pressesOn(c, false), false); c.t = 0.5; assert.equal(pressesOn(c, false), true); assert.equal(pressesOn(c, true), false);
});
test('side work pays: a jacket is two more blows, rice is sooner strength', () => {
  assert.equal(strengthMax({}), 3); assert.equal(strengthMax({ jacket: true }), 5); assert.ok(mendTime({ jobs: { road: 'done' } }) < mendTime({ jobs: {} }));
  for (const a of Object.values(ASK)) { assert.equal(a.a.filter((o) => o[2]).length, 1); a.a.forEach((o) => wordsIn(o[0]).forEach((w) => assert.ok(WORDS[w], w))); }
  assert.equal(WRECK.length, FOUND.length); for (const [x, z] of WRECK) assert.ok(height(x, z) > 0.2 && height(x, z) < 2.5, `wreckage at ${x}, ${z} lies ${height(x, z).toFixed(2)} m up`);
});
