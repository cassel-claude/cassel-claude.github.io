import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, assess, missing, emptyAnswers, addDays, addYear, longDate, localToday } from '../src/plan.mjs';
import { CONTROLS, applicable } from '../src/controls.mjs';
import { toBuffer } from '../src/docx.mjs';
import { soloSample, officeSample } from './fixtures.mjs';

const text = blocks => JSON.stringify(blocks);

test('a safeguard that is not in place is never described as in place', () => {
  for (const make of [soloSample, officeSample]) for (const answer of ['no', 'partly']) {
    for (const c of applicable(make())) {
      const a = make(); a.controls[c.id] = answer;
      const plan = buildPlan(a);
      assert.ok(!text(plan).includes(JSON.stringify(c.done).slice(1, -1)), `${c.id}=${answer} still claims: ${c.done}`);
      assert.ok(plan.some(b => b.t === 'open' && b.title.toLowerCase() === c.todo.toLowerCase()), `${c.id} missing from open items`);
      assert.ok(plan.some(b => b.t === 'control' && b.status !== 'In place' && b.text.includes(c.todo)), `${c.id} missing its status`);
    }
  }
});

test('every applicable safeguard appears once in the body and once in the risk table', () => {
  for (const a of [soloSample(), officeSample()]) {
    const plan = buildPlan(a), n = applicable(a).length;
    assert.equal(plan.filter(b => b.t === 'control').length, n);
    assert.equal(plan.find(b => b.t === 'table' && b.head[0] === 'Risk').rows.length, n);
  }
});

test('under 5,000 consumers: exemptions stated, no penetration test', () => {
  const s = text(buildPlan(soloSample()));
  assert.match(s, /exempt from four parts/);
  assert.ok(!s.includes('engage a provider for continuous monitoring'));
});

test('5,000 or more consumers: no exemption claimed anywhere', () => {
  const s = text(buildPlan(officeSample()));
  assert.ok(!/exempt/.test(s));
  assert.match(s, /report in writing at least once a year/);
});

test('FTC notice applies whatever the size', () => {
  for (const a of [soloSample(), officeSample()]) assert.match(text(buildPlan(a)), /500 or more consumers.*30 days/);
});

test('breach section says that access is presumed to be acquisition', () => {
  for (const a of [soloSample(), officeSample()]) {
    const plan = buildPlan(a);
    assert.match(text(plan), /presumes that they acquired it/);
    assert.ok(plan.some(b => b.t === 'ol' && b.items.some(i => /Unauthorized access counts unless/.test(i))), 'missing from the breach sheet');
  }
});

test('larger firms get the contents of the annual report', () => {
  assert.match(text(buildPlan(officeSample())), /annual written report covers the overall status/);
  assert.ok(!text(buildPlan(soloSample())).includes('annual written report covers'));
});

test('an outside Qualified Individual needs a named overseer in the firm', () => {
  const a = officeSample(); a.seniorName = ' ';
  assert.deepEqual(missing(a).map(m => m.id), ['seniorName']);
  assert.throws(() => buildPlan(a), /seniorName/);
  assert.match(text(buildPlan(officeSample())), /remains responsible for complying/);
});

test('blank answers cannot produce a plan', () => {
  const ids = missing(emptyAnswers()).map(m => m.id);
  for (const id of ['firm', 'consumers', 'qiName', 'mfaTax']) assert.ok(ids.includes(id), id);
  assert.throws(() => buildPlan(emptyAnswers()));
});

test('questions follow the office: solo, paperless, no cloud, no remote', () => {
  const a = { ...soloSample(), paper: false, cloud: false, remote: false };
  const ids = applicable(a).map(c => c.id);
  for (const id of ['paper', 'mfaCloud', 'mfaRemote', 'unique', 'offboard', 'pentest']) assert.ok(!ids.includes(id), id);
});

test('dates do not drift, including leap days and year ends', () => {
  assert.equal(addDays('2026-12-29', 7), '2027-01-05');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addYear('2028-02-29'), '2029-02-28');
  assert.equal(longDate('2027-01-01'), 'January 1, 2027');
  assert.equal(localToday(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
  const a = soloSample(); a.effective = '2027-02-30';
  assert.deepEqual(missing(a).map(m => m.id), ['effective']);
});

test('open items run in date order', () => {
  const due = assess(officeSample()).open.map(o => o.due);
  assert.deepEqual(due, [...due].sort());
});

test('all-clear plan has no open items and says so', () => {
  const a = soloSample(); for (const c of CONTROLS) a.controls[c.id] = 'yes';
  const plan = buildPlan(a);
  assert.equal(plan.filter(b => b.t === 'open').length, 0);
  assert.match(text(plan), /no open items on the effective date/);
});

test('one open item reads as singular', () => {
  const a = soloSample(); for (const c of CONTROLS) a.controls[c.id] = 'yes'; a.controls.backup = 'no';
  assert.match(text(buildPlan(a)), /This is the 1 safeguard not fully/);
});

test('exports valid Word files with special characters in the firm name', async () => {
  for (const a of [soloSample(), officeSample()]) {
    const buf = await toBuffer(buildPlan(a));
    assert.equal(buf.subarray(0, 2).toString(), 'PK');
    assert.ok(buf.length > 8000);
  }
});

test('copy has no placeholders left in it', () => {
  for (const a of [soloSample(), officeSample()]) assert.ok(!/undefined|null|NaN|\[object|TODO/.test(text(buildPlan(a))));
});
