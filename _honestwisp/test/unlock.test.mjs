import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import handler, { unlock, YEAR } from '../api/unlock.mjs';
import { readLicence } from '../src/licence.mjs';

const pair = () => { const k = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return { priv: k.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'), pub: k.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') }; };
const { priv, pub } = pair();
const env = { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_PAYMENT_LINK_ID: 'plink_wisp', LICENCE_PRIVATE_KEY: priv };
const id = 'cs_test_abcdefghij1234567890';
const created = Math.floor(Date.now() / 1000);
const session = (o = {}) => ({ id, created, payment_link: 'plink_wisp', payment_status: 'paid', payment_intent: { latest_charge: { refunded: false } }, ...o });
const stripe = (body, status = 200) => async () => ({ status, ok: status < 400, json: async () => body });

test('a paid session gives a licence the browser accepts for a year', async () => {
  const r = await unlock(id, env, stripe(session()));
  assert.equal(r.status, 200);
  assert.equal((await readLicence(r.body.licence, pub)).exp, created + YEAR);
  assert.equal(await readLicence(r.body.licence, pub, (created + YEAR + 1) * 1000), null);
});

test('payments that must not unlock', async () => {
  const cases = [[session({ payment_link: 'plink_other' }), 403], [session({ payment_link: null }), 403], [session({ payment_status: 'unpaid' }), 402],
    [session({ payment_intent: { latest_charge: { refunded: true } } }), 403], [session({ payment_intent: { latest_charge: { disputed: true } } }), 403]];
  for (const [body, status] of cases) { const r = await unlock(id, env, stripe(body)); assert.equal(r.status, status); assert.ok(!r.body.licence); }
});

test('bad input never reaches Stripe', async () => {
  const never = () => { throw new Error('called Stripe'); };
  for (const bad of ['', undefined, 'cs_test_', '../customers', `${id}/../../customers`, `${id}?x=1`]) assert.equal((await unlock(bad, env, never)).status, 400);
});

test('missing settings and Stripe errors fail closed', async () => {
  assert.equal((await unlock(id, {}, stripe(session()))).status, 500);
  assert.equal((await unlock(id, env, stripe({}, 404))).status, 404);
  assert.equal((await unlock(id, env, stripe({}, 401))).status, 502);
  assert.equal((await unlock(id, env, async () => { throw new Error('down'); })).status, 502);
});

test('forged, altered and junk licences are refused', async () => {
  const { body } = await unlock(id, env, stripe(session()));
  const [payload, sig] = body.licence.split('.');
  const longer = Buffer.from(JSON.stringify({ v: 1, id: 'x', iat: 1, exp: 9e9 })).toString('base64url');
  for (const bad of [`${longer}.${sig}`, payload, `${payload}.`, `${body.licence}.x`, 'hello', '', null]) assert.equal(await readLicence(bad, pub), null);
  assert.equal(await readLicence(body.licence, pair().pub), null);
});

test('the endpoint refuses other methods and is never cached', async () => {
  const out = { headers: {} };
  const res = { setHeader: (k, v) => { out.headers[k] = v; }, status: s => { out.status = s; return res; }, json: b => { out.body = b; } };
  await handler({ method: 'POST', query: {} }, res);
  assert.equal(out.status, 405);
  assert.equal(out.headers['Cache-Control'], 'no-store');
});
