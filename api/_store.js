// Storage for enquiries. On Vercel it uses Upstash Redis (free tier), connected from
// Vercel → Storage → Upstash, which sets KV_REST_API_URL / KV_REST_API_TOKEN
// (or UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN). Locally, with no database
// configured, it keeps data in memory so the demo can be tried with dev-server.mjs.
// Files starting with "_" in /api are helpers, not endpoints.

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function redis(...command) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(command)
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.error) throw new Error(`Storage error: ${data.error || r.status}`);
  return data.result;
}

// In-memory fallback for local runs only (kept on globalThis so it survives module reloads).
const mem = (globalThis.__demoStore ??= { lists: new Map(), counters: new Map() });
const memoryStore = {
  async push(key, value, max) {
    const list = mem.lists.get(key) || [];
    list.unshift(value);
    mem.lists.set(key, list.slice(0, max));
  },
  async list(key) { return mem.lists.get(key) || []; },
  async hit(key, windowSec) {
    const now = Date.now();
    const c = mem.counters.get(key);
    if (!c || c.reset < now) { mem.counters.set(key, { n: 1, reset: now + windowSec * 1000 }); return 1; }
    return ++c.n;
  }
};

const redisStore = {
  async push(key, value, max) {
    await redis("LPUSH", key, value);
    await redis("LTRIM", key, 0, max - 1);
  },
  async list(key) { return (await redis("LRANGE", key, 0, -1)) || []; },
  async hit(key, windowSec) {
    const n = await redis("INCR", key);
    if (n === 1) await redis("EXPIRE", key, windowSec);
    return n;
  }
};

export function getStore() {
  if (URL_ && TOKEN) return redisStore;
  if (process.env.VERCEL) return null; // deployed without a database: refuse rather than lose data
  return memoryStore;
}

export function clientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  return (Array.isArray(fwd) ? fwd[0] : (fwd || "")).split(",")[0].trim() || req.socket?.remoteAddress || "unknown";
}
