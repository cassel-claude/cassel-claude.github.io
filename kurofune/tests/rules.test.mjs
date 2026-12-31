// Run with: node --test kurofune/tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WORDS, CHATTER, HAILS, LEAVES, Learner, NEED, parse, plain, grasp, understood, wordsIn } from '../js/language.js';
import { Battle } from '../js/battle-core.js';
import { noticeRate, sightRange } from '../js/stealth.js';
import { PLACES, ROADS, height, slope } from '../js/terrain.js';

test('a line goes from noise to sense as words are learned', () => {
  const jp = '{fune} wa {tono} no mono da. {nanban} ni {kaesu} na.', l = new Learner();
  assert.equal(grasp(jp, l.known), 0);
  l.teach(['fune', 'tono']); assert.equal(grasp(jp, l.known), 0.5); assert.equal(understood(jp, l.known), false);
  l.teach(['nanban', 'kaesu']); assert.equal(understood(jp, l.known), true);
  assert.equal(plain('{kuru:kita}.'), 'kita.'); assert.deepEqual(parse('{kuru:kita}')[0], { id: 'kuru', text: 'kita' });
});
test('hearing a word enough times teaches it, once', () => {
  const l = new Learner(), got = []; l.onLearn = (id) => got.push(id);
  for (let i = 0; i < NEED + 2; i++) l.hear('{umi}.');
  assert.deepEqual(got, ['umi']); assert.deepEqual([...new Learner(JSON.parse(JSON.stringify(l))).known], ['umi']);
});
test('every line in the game uses defined words, and every word can be learned', () => {
  const src = ['story', 'jobs'].map((f) => readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8')).join('\n'), lines = [...src.matchAll(/'((?:[^'\\\n]|\\.)*\{\w+(?::[^}]+)?\}(?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1]).filter((s) => !s.includes('$'));
  const heard = new Set([...lines, ...Object.values(CHATTER).flat().map((l) => l[0])].flatMap(wordsIn)); LEAVES.forEach((l) => l.words.forEach((w) => { assert.ok(WORDS[w], w); heard.add(w); }));
  assert.ok(lines.length > 40, `found ${lines.length} lines`); assert.deepEqual(Object.keys(WORDS).filter((w) => !heard.has(w)), []);
});
test('each watchman question has exactly one safe answer', () => { for (const h of HAILS) { wordsIn(h.q[0]); assert.equal(h.a.filter((a) => a[2]).length, 1, h.q[1]); } });

test('watchmen: grass hides, walls block, backs are blind, disguise and night help', () => {
  const at = (o) => noticeRate({ dx: 0, dz: 8, facing: 0, ...o });
  assert.ok(at({}) > 0.5); assert.equal(at({ hidden: true, crouch: true }), 0); assert.equal(at({ blocked: true }), 0); assert.equal(at({ facing: Math.PI }), 0);
  assert.ok(at({ disguise: true }) < at({})); assert.ok(at({ night: 1 }) < at({})); assert.ok(sightRange({ night: 1, crouch: true }) < sightRange({ night: 0 }) / 2);
});

const fight = (set, when = 602) => { const b = new Battle({ A: set.includes('A'), B: set.includes('B'), C: set.includes('C') }); while (!b.result) { b.step(0.25); if (b.t >= 540) b.play('B'); if (b.t >= when) { b.play('A'); b.play('C'); } } return b.result; };
test('Sekigahara turns on the secrets you brought', () => {
  assert.equal(fight('').who, 'west'); assert.equal(fight('C').who, 'west');
  assert.equal(fight('AB').who, 'east'); const all = fight('ABC'); assert.equal(all.who, 'east'); assert.equal(all.turned, 3); assert.ok(all.t < fight('AB').t, 'three secrets win sooner than two');
  assert.ok(fight('ABC', 700).t > all.t, 'waiting costs time');
});
test('an order you have no secret for does nothing', () => { const b = new Battle({}); b.t = 620; for (const k of ['A', 'B', 'C']) assert.equal(b.play(k), false); });

test('every place stands on level, dry ground and roads stay walkable', () => {
  for (const [k, p] of Object.entries(PLACES)) assert.ok(height(p.x, p.z) > 1 && slope(p.x, p.z) < 0.2, k);
  for (const line of ROADS) for (let i = 1; i < line.length; i++) for (let t = 0; t <= 1; t += 0.05) { const x = line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, z = line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t; assert.ok(height(x, z) > -0.9 && slope(x, z) < 0.9, `${x | 0},${z | 0}`); }
});
