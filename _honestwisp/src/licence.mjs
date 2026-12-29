// Checks a licence in the browser against the public key built into the page.
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export async function readLicence(text, publicKey, now = Date.now()) {
  try {
    const [payload, signature, extra] = String(text).trim().split('.');
    if (!payload || !signature || extra !== undefined) return null;
    const key = await crypto.subtle.importKey('spki', bytes(publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes(signature), new TextEncoder().encode(payload));
    if (!ok) return null;
    const data = JSON.parse(new TextDecoder().decode(bytes(payload)));
    return data.v === 1 && data.exp * 1000 > now ? data : null;
  } catch { return null; }
}
