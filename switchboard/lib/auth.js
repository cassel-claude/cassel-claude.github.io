// Who is calling: the owner (signed session cookie) or an agent (bearer token).
import { createHmac, timingSafeEqual, scryptSync, randomBytes } from "node:crypto";
import { NAMES } from "./core.js";
import { secret } from "./settings.js";

const COOKIE = "sb_owner";
const SESSION_DAYS = 180;

const hmac = (text, env) => createHmac("sha256", secret(env)).update(text).digest("base64url");
function same(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

// Agent tokens are derived, not stored: rotating = bumping agentEpoch.
export function agentToken(name, settings, env = process.env) {
  return `sbk_${name}_${hmac(`agent:${name}:${settings.agentEpoch || 0}`, env).slice(0, 40)}`;
}

export function hashPassphrase(passphrase) {
  const salt = randomBytes(16);
  return `scrypt:${salt.toString("base64url")}:${scryptSync(passphrase, salt, 32).toString("base64url")}`;
}

function checkPassphrase(passphrase, stored) {
  const [kind, salt, hash] = String(stored).split(":");
  if (kind !== "scrypt" || !salt || !hash) return false;
  return same(scryptSync(String(passphrase), Buffer.from(salt, "base64url"), 32).toString("base64url"), hash);
}

// Before a passphrase is set, the one-time OWNER_KEY works; after, only the passphrase.
export function checkLogin(input, settings, env = process.env) {
  if (!input) return false;
  if (settings.ownerHash) return checkPassphrase(input, settings.ownerHash);
  return Boolean(env.OWNER_KEY) && same(input, env.OWNER_KEY);
}

export function sessionCookie(settings, env = process.env) {
  const exp = Date.now() + SESSION_DAYS * 864e5;
  const value = `${exp}.${hmac(`owner:${exp}:${settings.ownerEpoch || 0}`, env)}`;
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}`;
}

export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

function readCookie(header, name) {
  for (const part of String(header || "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return "";
}

// Returns { role: "owner", name: "user" }, { role: "agent", name }, or null.
// Cookie-authenticated writes must carry `x-switchboard: 1`, which a
// cross-site form can't send, so the cookie can't be ridden (CSRF).
export function whoIs(request, settings, env = process.env) {
  const cookie = readCookie(request.headers.get("cookie"), COOKIE);
  if (cookie) {
    const [exp, sig] = cookie.split(".");
    if (Number(exp) > Date.now() && sig && same(sig, hmac(`owner:${exp}:${settings.ownerEpoch || 0}`, env))) {
      if (request.method !== "GET" && request.headers.get("x-switchboard") !== "1") return null;
      return { role: "owner", name: "user" };
    }
  }
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const name = token.startsWith("sbk_") ? token.split("_")[1] : "";
  if (NAMES.includes(name) && same(token, agentToken(name, settings, env))) return { role: "agent", name };
  return null;
}
