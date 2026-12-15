// Real dependencies for the Vercel functions.
import { redisStore, redisFromEnv } from "./store.js";

// Keeps the function alive until background routing finishes. This is the same
// lookup @vercel/functions' waitUntil does, without adding a dependency.
function waitUntil(promise) {
  const ctx = globalThis[Symbol.for("@vercel/request-context")]?.get?.();
  if (ctx?.waitUntil) return ctx.waitUntil(promise);
  console.log("waitUntil unavailable: background routing may be cut short");
}

export const deps = {
  store: () => redisStore(redisFromEnv(process.env)),
  env: process.env,
  http: (...args) => fetch(...args),
  waitUntil,
  log: (...args) => console.log(...args),
};
