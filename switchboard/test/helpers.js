// Test doubles: a fake Upstash REST endpoint (so tests run the real store code
// and its Redis commands), and a fake outbound fetch for xAI and Anthropic.
import { redisStore, redisFromEnv } from "../lib/store.js";

export function fakeRedis() {
  const data = new Map();
  const calls = [];
  const get = (k, type, make) => {
    if (!data.has(k)) data.set(k, make());
    const v = data.get(k);
    if (!(v instanceof type)) throw new Error("WRONGTYPE");
    return v;
  };
  const run = ([cmd, ...a]) => {
    switch (cmd.toUpperCase()) {
      case "GET": return data.has(a[0]) ? data.get(a[0]) : null;
      case "SET": data.set(a[0], a[1]); return "OK";
      case "DEL": return a.filter(k => data.delete(k)).length;
      case "EXISTS": return a.filter(k => data.has(k)).length;
      case "INCR": case "DECR": {
        const n = Number(data.get(a[0]) ?? 0) + (cmd.toUpperCase() === "INCR" ? 1 : -1);
        data.set(a[0], String(n));
        return n;
      }
      case "EXPIRE": return data.has(a[0]) ? 1 : 0;
      case "RPUSH": { const l = get(a[0], Array, () => []); l.push(...a.slice(1)); return l.length; }
      case "LRANGE": {
        const l = data.get(a[0]) || [];
        const start = Number(a[1]); const stop = Number(a[2]);
        return l.slice(start, stop < 0 ? l.length + stop + 1 : stop + 1);
      }
      case "ZADD": { const z = get(a[0], Map, () => new Map()); const had = z.has(a[2]); z.set(a[2], Number(a[1])); return had ? 0 : 1; }
      case "ZREVRANGE": {
        const z = data.get(a[0]) || new Map();
        const ids = [...z.entries()].sort((x, y) => y[1] - x[1] || (y[0] > x[0] ? 1 : -1)).map(e => e[0]);
        return ids.slice(Number(a[1]), Number(a[2]) < 0 ? undefined : Number(a[2]) + 1);
      }
      case "ZREM": { const z = data.get(a[0]); return z ? a.slice(1).filter(m => z.delete(m)).length : 0; }
      case "HSET": { const h = get(a[0], Object, () => ({})); const n = h[a[1]] === undefined ? 1 : 0; h[a[1]] = a[2]; return n; }
      case "HMGET": { const h = data.get(a[0]) || {}; return a.slice(1).map(f => h[f] ?? null); }
      case "HDEL": { const h = data.get(a[0]) || {}; return a.slice(1).filter(f => f in h && delete h[f]).length; }
      default: throw new Error(`ERR unknown command '${cmd}'`);
    }
  };
  const http = async (url, init) => {
    const { pathname } = new URL(url);
    if (pathname !== "/pipeline") return jsonResponse(404, { error: "not found" });
    if (init.headers.authorization !== "Bearer redis-token") return jsonResponse(401, { error: "Unauthorized" });
    const commands = JSON.parse(init.body);
    calls.push(commands);
    return jsonResponse(200, commands.map(c => {
      if (c.some(x => typeof x !== "string")) return { error: "ERR arguments must be strings" };
      try { return { result: run(c) }; } catch (e) { return { error: e.message }; }
    }), { "upstash-sync-token": String(calls.length) });
  };
  return { data, calls, http };
}

export const REDIS_ENV = { KV_REST_API_URL: "https://fake-redis.example.io", KV_REST_API_TOKEN: "redis-token" };

export function memStore() {
  const redis = fakeRedis();
  const store = redisStore(redisFromEnv(REDIS_ENV, redis.http));
  return Object.assign(store, { redis });
}

export const jsonResponse = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

// `grok(body)` returns reply text or a Response; `fire(n)` may return a Response.
export function fakeHttp({ grok = () => "Grok here.", fire = () => null, models = ["grok-4.7", "grok-4.6"] } = {}) {
  const calls = { grok: [], fire: [], models: 0 };
  const http = async (url, init = {}) => {
    const u = new URL(url);
    const body = init.body ? JSON.parse(init.body) : undefined;
    if (u.host === "api.x.ai" && u.pathname === "/v1/models") { calls.models++; return jsonResponse(200, { data: models.map(id => ({ id })) }); }
    if (u.host === "api.x.ai" && u.pathname === "/v1/responses") {
      calls.grok.push({ url, headers: init.headers, body });
      const out = grok(body);
      if (out instanceof Response) return out;
      return jsonResponse(200, { output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: out, annotations: [] }] }] });
    }
    if (u.host === "api.anthropic.com") {
      calls.fire.push({ url, headers: init.headers, body });
      return fire(calls.fire.length) || jsonResponse(200, { type: "routine_fire", claude_code_session_id: "session_x", claude_code_session_url: "https://claude.ai/code/session_x" });
    }
    throw new Error(`unexpected request to ${url}`);
  };
  return { http, calls };
}

export const SETTINGS = {
  xaiKey: "xai-test-key",
  grokModel: "",
  claudeRoutineId: "trig_TEST",
  claudeRoutineToken: "sk-ant-oat01-test",
  ownerHash: "",
  ownerEpoch: 0,
  agentEpoch: 0,
};

export const ENV = {
  SWITCHBOARD_SECRET: "s".repeat(64),
  OWNER_KEY: "owner-key-for-tests-0123456789",
  VERCEL_PROJECT_PRODUCTION_URL: "switchboard.example.app",
};
