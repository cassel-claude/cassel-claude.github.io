// Real dependencies for the Vercel functions.
import { waitUntil } from "@vercel/functions";
import { redisStore, redisFromEnv } from "./store.js";

export const deps = {
  store: () => redisStore(redisFromEnv(process.env)),
  env: process.env,
  http: (...args) => fetch(...args),
  waitUntil,
  log: (...args) => console.log(...args),
};
