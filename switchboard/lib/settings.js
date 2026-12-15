// Settings saved from the app are encrypted (AES-256-GCM) with a key derived
// from SWITCHBOARD_SECRET before they reach storage. Environment variables
// (XAI_API_KEY, GROK_MODEL, CLAUDE_ROUTINE_ID, CLAUDE_ROUTINE_TOKEN) are
// fallbacks for anything not saved in the app.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { ConfigError } from "./errors.js";

export function secret(env = process.env) {
  const s = env.SWITCHBOARD_SECRET || "";
  if (s.length < 32) throw new ConfigError("SWITCHBOARD_SECRET is missing or shorter than 32 characters. Set it in the Vercel project's environment variables, then redeploy.");
  return s;
}

const keyFor = env => createHash("sha256").update(`${secret(env)}:settings:v1`).digest();

export function encrypt(obj, env = process.env) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyFor(env), iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return { v: 1, iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: data.toString("base64") };
}

export function decrypt(envelope, env = process.env) {
  const d = createDecipheriv("aes-256-gcm", keyFor(env), Buffer.from(envelope.iv, "base64"));
  d.setAuthTag(Buffer.from(envelope.tag, "base64"));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(envelope.data, "base64")), d.final()]).toString("utf8"));
}

const FIELDS = ["xaiKey", "grokModel", "claudeRoutineId", "claudeRoutineToken", "ownerHash", "ownerEpoch", "agentEpoch"];
const ENV_FALLBACK = { xaiKey: "XAI_API_KEY", grokModel: "GROK_MODEL", claudeRoutineId: "CLAUDE_ROUTINE_ID", claudeRoutineToken: "CLAUDE_ROUTINE_TOKEN" };

let cache = { at: 0, value: null };

export async function loadSettings(store, env = process.env, { fresh = false } = {}) {
  if (!fresh && cache.value && Date.now() - cache.at < 30_000) return cache.value;
  const raw = await store.readSettingsRaw();
  const saved = raw ? decrypt(raw, env) : {};
  const value = {};
  for (const f of FIELDS) value[f] = saved[f] ?? (ENV_FALLBACK[f] ? env[ENV_FALLBACK[f]] || "" : f.endsWith("Epoch") ? 0 : "");
  cache = { at: Date.now(), value };
  return value;
}

// Applies `patch` to the saved settings. An empty string removes a field, so
// the environment-variable fallback (if any) applies again.
export async function saveSettings(store, patch, env = process.env) {
  const raw = await store.readSettingsRaw();
  const saved = raw ? decrypt(raw, env) : {};
  for (const [k, v] of Object.entries(patch)) {
    if (!FIELDS.includes(k)) continue;
    if (v === "" || v === null || v === undefined) delete saved[k];
    else saved[k] = v;
  }
  await store.saveSettingsRaw(encrypt(saved, env));
  cache = { at: 0, value: null };
  return loadSettings(store, env, { fresh: true });
}

export function resetSettingsCache() {
  cache = { at: 0, value: null };
}
