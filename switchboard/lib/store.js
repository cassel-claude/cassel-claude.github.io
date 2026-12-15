// Conversation storage in Redis, over the Upstash REST API (plain fetch, no SDK).
//
// Keys:
//   sb:meta:<id>   thread metadata JSON (title, creator, created)
//   sb:msgs:<id>   list of message JSON, oldest first (RPUSH is atomic, so
//                  concurrent replies from Grok and Claude never overwrite each other)
//   sb:halt:<id>   "1" while the thread is paused
//   sb:recent      sorted set: thread id -> last activity (ms), for the thread list
//   sb:summary     hash: thread id -> {id, title, lastFrom, preview, at}
//   sb:settings    encrypted settings envelope (see settings.js)
//   sb:signin:<n>  sign-in attempts in 15-minute window n (expires on its own)
import { randomBytes } from "node:crypto";
import { ConfigError } from "./errors.js";
import { plainText } from "./core.js";

const THREAD_ID = /^[a-z0-9]{8,32}$/;
export const timeKey = () => Date.now().toString(36).padStart(9, "0");
const rand = (n = 3) => randomBytes(n).toString("hex");
const K = {
  meta: id => `sb:meta:${id}`,
  msgs: id => `sb:msgs:${id}`,
  halt: id => `sb:halt:${id}`,
  recent: "sb:recent",
  summary: "sb:summary",
  settings: "sb:settings",
  signin: n => `sb:signin:${n}`,
};

// Vercel's Upstash integration names the variables KV_REST_API_*; Upstash's own
// console names them UPSTASH_REDIS_REST_*. Either works (same order as @upstash/redis).
export function redisFromEnv(env, http = (...a) => fetch(...a)) {
  const url = (env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL || "").replace(/\/+$/, "");
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN || "";
  if (!url || !token) {
    throw new ConfigError("No database is connected yet. In Vercel, open the project → Storage → Connect Database → Upstash for Redis, then redeploy.");
  }
  let syncToken = ""; // read-your-writes across replicas, as the official SDK does
  async function pipeline(commands) {
    const r = await http(`${url}/pipeline`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        ...(syncToken ? { "upstash-sync-token": syncToken } : {}),
      },
      body: JSON.stringify(commands.map(c => c.map(String))),
    });
    const data = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(data)) throw new Error(`Redis HTTP ${r.status}${data?.error ? `: ${data.error}` : ""}`);
    syncToken = r.headers.get("upstash-sync-token") || syncToken;
    return data.map((d, i) => {
      if (d?.error) throw new Error(`Redis ${commands[i][0]}: ${d.error}`);
      return d?.result ?? null;
    });
  }
  return { pipeline };
}

const parse = s => {
  if (typeof s !== "string") return null;
  try { return JSON.parse(s); } catch { return null; }
};

export function redisStore(redis) {
  return {
    async createThread({ title, by }) {
      const id = timeKey() + rand(3);
      const meta = { id, title, by, created: new Date().toISOString() };
      await redis.pipeline([["SET", K.meta(id), JSON.stringify(meta)]]);
      return meta;
    },

    // `since` skips the first N messages, so a client that already has N gets
    // only what's new. `total` is the message count as of this read.
    async readThread(id, { since = 0 } = {}) {
      if (!THREAD_ID.test(String(id))) return null;
      since = Math.max(0, Math.floor(Number(since)) || 0);
      const [meta, halted, raw] = await redis.pipeline([
        ["GET", K.meta(id)], ["EXISTS", K.halt(id)], ["LRANGE", K.msgs(id), since, -1],
      ]);
      if (!meta) return null;
      const messages = (raw || []).map(parse).filter(Boolean);
      return { meta: parse(meta), halted: Number(halted) > 0, messages, total: since + messages.length };
    },

    async addMessage(id, msg) {
      const saved = { id: `${timeKey()}-${rand(3)}`, at: new Date().toISOString(), ...msg };
      const [metaRaw] = await redis.pipeline([["GET", K.meta(id)]]);
      const meta = parse(metaRaw) || {};
      const summary = { id, title: meta.title || "", lastFrom: saved.from, preview: plainText(saved.text).slice(0, 160), at: saved.at };
      await redis.pipeline([
        ["RPUSH", K.msgs(id), JSON.stringify(saved)],
        ["ZADD", K.recent, Date.now(), id],
        ["HSET", K.summary, id, JSON.stringify(summary)],
      ]);
      return saved;
    },

    // Newest first.
    async listThreads(limit = 100) {
      const [ids] = await redis.pipeline([["ZREVRANGE", K.recent, 0, limit - 1]]);
      if (!ids?.length) return [];
      const [rows] = await redis.pipeline([["HMGET", K.summary, ...ids]]);
      return (rows || []).map(parse).filter(Boolean);
    },

    async setHalted(id, halted) {
      await redis.pipeline([halted ? ["SET", K.halt(id), "1"] : ["DEL", K.halt(id)]]);
    },

    async deleteThread(id) {
      await redis.pipeline([
        ["DEL", K.meta(id), K.msgs(id), K.halt(id)], ["ZREM", K.recent, id], ["HDEL", K.summary, id],
      ]);
    },

    async readSettingsRaw() {
      const [raw] = await redis.pipeline([["GET", K.settings]]);
      return parse(raw);
    },

    async saveSettingsRaw(envelope) {
      await redis.pipeline([["SET", K.settings, JSON.stringify(envelope)]]);
    },

    // Counts a sign-in attempt in `window` and returns the count so far. INCR is
    // atomic, so parallel guesses can't all slip under the limit.
    async countSignIn(window, ttlSeconds) {
      const [n] = await redis.pipeline([["INCR", K.signin(window)], ["EXPIRE", K.signin(window), ttlSeconds]]);
      return Number(n);
    },

    // A successful sign-in gives its attempt back.
    async uncountSignIn(window) {
      await redis.pipeline([["DECR", K.signin(window)]]);
    },
  };
}
