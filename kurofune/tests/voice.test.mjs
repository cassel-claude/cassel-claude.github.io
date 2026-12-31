// Run with: node --test kurofune/tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { ASIDES, script } from './script.mjs';
import { clipId } from '../js/voice.js';
import { PACKS, CLIPS } from '../voice/index.js';

const lines = await script(), here = (f) => new URL(f, import.meta.url);

test('every spoken line in the story has a recording, and none is left over', () => {
  const ids = new Set(lines.map((l) => clipId(l.by, l.text)));
  assert.equal(ids.size, lines.length, 'two lines share a number');
  assert.deepEqual(lines.filter((l) => !CLIPS[clipId(l.by, l.text)]).map((l) => `${l.by}: ${l.text}`), []);
  assert.deepEqual(Object.keys(CLIPS).filter((k) => !ids.has(k)), []);
});
test('the narrator\u2019s asides are still what the game shows', () => {
  const main = readFileSync(here('../js/main.js'), 'utf8') + readFileSync(here('../js/brawl.js'), 'utf8'); for (const t of ASIDES) assert.ok(main.includes(t), t);
});
test('each recording is whole and begins with sound', () => {
  const packs = PACKS.map((p) => readFileSync(here(`../voice/${p}.mp3`))), end = PACKS.map(() => 0);
  for (const [k, [p, from, size, secs]] of Object.entries(CLIPS)) {
    assert.equal(from, end[p], k); end[p] += size; assert.ok(packs[p][from] === 0xff && (packs[p][from + 1] & 0xe0) === 0xe0, `${k} does not start on a frame`); assert.ok(secs > 0.25 && Math.abs(size / 6000 - secs) < 0.4, `${k} lasts ${secs}`);
  }
  PACKS.forEach((p, i) => assert.equal(end[i], statSync(here(`../voice/${p}.mp3`)).size));
});
