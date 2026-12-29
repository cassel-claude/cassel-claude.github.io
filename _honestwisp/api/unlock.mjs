// GET /api/unlock?session_id=cs_...
// Confirms with Stripe that this Checkout session paid for HonestWISP and
// returns a signed licence. Receives no plan answers and stores nothing.
import { createPrivateKey, sign } from 'node:crypto';

export const YEAR = 365 * 24 * 60 * 60;

export async function unlock(sessionId, env = process.env, fetcher = fetch) {
  const { STRIPE_SECRET_KEY, STRIPE_PAYMENT_LINK_ID, LICENCE_PRIVATE_KEY } = env;
  if (!STRIPE_SECRET_KEY || !STRIPE_PAYMENT_LINK_ID || !LICENCE_PRIVATE_KEY) return fail(500, 'not_configured');
  if (!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(sessionId || '')) return fail(400, 'bad_session');

  let res;
  try {
    res = await fetcher(`https://api.stripe.com/v1/checkout/sessions/${sessionId}?expand[]=payment_intent.latest_charge`,
      { headers: { Authorization: `Bearer ${STRIPE_SECRET_KEY}` } });
  } catch { return fail(502, 'stripe_unreachable'); }
  if (res.status === 404) return fail(404, 'unknown_session');
  if (!res.ok) return fail(502, 'stripe_error');
  const s = await res.json();

  // The Stripe account may sell other things. Only this product's link counts.
  if (s.payment_link !== STRIPE_PAYMENT_LINK_ID) return fail(403, 'other_product');
  if (s.payment_status !== 'paid' && s.payment_status !== 'no_payment_required') return fail(402, 'not_paid');
  const charge = s.payment_intent?.latest_charge;
  if (charge?.refunded || charge?.disputed) return fail(403, 'refunded');

  const payload = Buffer.from(JSON.stringify({ v: 1, id: s.id.slice(-12), iat: s.created, exp: s.created + YEAR })).toString('base64url');
  const key = createPrivateKey({ key: Buffer.from(LICENCE_PRIVATE_KEY, 'base64'), format: 'der', type: 'pkcs8' });
  const signature = sign('sha256', Buffer.from(payload), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return { status: 200, body: { licence: `${payload}.${signature}` } };
}
const fail = (status, error) => ({ status, body: { error } });

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'method' }); }
  const id = Array.isArray(req.query.session_id) ? req.query.session_id[0] : req.query.session_id;
  const { status, body } = await unlock(id);
  if (status >= 500) console.error('unlock failed:', body.error);
  res.status(status).json(body);
}
