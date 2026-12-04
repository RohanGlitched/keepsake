import "server-only";
import { cacheGet, cacheSet, readJson, writeJson } from "./cache";
import { fixtureFor, fixturesOn, recordFixture } from "./cgfixtures";
import { COL, firestoreOn, fsBump, fsGetMap } from "./store/fs";

// The one Coingecko client. Server only: the key never reaches a browser.
// Gate: at most 4 requests in flight, starts spaced >= 120 ms, and <= 100 starts per rolling minute
// (four Long Tail products share one 500 rpm key). Backoff on 429/5xx: 1 s, 2 s, 4 s with jitter.
// Cache: memory + disk with a TTL per endpoint; on failure we serve the last good value marked stale.

const BASE = process.env.COINGECKO_BASE || "https://pro-api.coingecko.com/api/v3";
const KEY = process.env.COINGECKO_API_KEY || "";
const MAX_IN_FLIGHT = 4;
const MIN_SPACING_MS = 120;
const MAX_PER_MINUTE = 100;
/** Hard stop for the month, shared by every instance through the Firestore counter. The plan has 500k; we promise ourselves far less. */
export const MONTHLY_BUDGET = Number(process.env.CG_MONTHLY_BUDGET) || 72_000;
/** A Demo key lives on api.coingecko.com and uses another header. The RWA and onchain endpoints need a paid (Pro) key. */
const DEMO = /\/\/api\.coingecko\.com/.test(BASE);

let inFlight = 0;
let lastStart = 0;
const starts: number[] = [];
const waiters: (() => void)[] = [];
const pending = new Map<string, Promise<CgResult<unknown>>>();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function acquire() {
  for (;;) {
    const now = Date.now();
    while (starts.length && now - starts[0] > 60_000) starts.shift();
    const spacing = lastStart + MIN_SPACING_MS - now;
    if (inFlight < MAX_IN_FLIGHT && starts.length < MAX_PER_MINUTE && spacing <= 0) {
      inFlight++;
      lastStart = now;
      starts.push(now);
      return;
    }
    if (inFlight >= MAX_IN_FLIGHT) await new Promise<void>((r) => waiters.push(r));
    else await sleep(Math.max(spacing, starts.length >= MAX_PER_MINUTE ? 60_000 - (now - starts[0]) + 5 : 0, 20));
  }
}
function release() {
  inFlight--;
  waiters.shift()?.();
}

export type CgResult<T> = { data: T; fetchedAt: number; stale: boolean; error?: CgErrorKind };

/** Why a Coingecko read gave nothing: "not-found" is an answer (Coingecko has no such thing); the rest mean we did not get one. */
export type CgErrorKind = "key-missing" | "rate" | "budget" | "not-found" | "bad-request" | "unavailable";
export class CgError extends Error {
  constructor(public kind: CgErrorKind, message: string) { super(message); }
}
/** Reads that returned nothing because Coingecko did not answer (as opposed to answering "no such thing"). */
export const cgUnanswered = (e?: CgErrorKind) => e != null && e !== "not-found";

type Meta = { month: string; calls: number; byEndpoint: Record<string, { calls: number; last: number }> };
const META_FILE = "cg-meta.json";
let meta: Meta | null = null;
function family(p: string) {
  return p
    .split("?")[0]
    .replace(/\/coins\/solana\/contract\/[^/]+/, "/coins/solana/contract/{mint}")
    .replace(/\/coins\/(?!solana\/contract)[^/]+/, "/coins/{id}")
    .replace(/\/rwas\/(?!markets)[^/]+/, "/rwas/{id}")
    .replace(/\/tokens\/[^/]+/, "/tokens/{mint}")
    .replace(/\/token_price\/[^/]+/, "/token_price/{mints}");
}
function record(p: string): Promise<void> {
  const month = new Date().toISOString().slice(0, 7);
  meta ??= readJson<Meta>(META_FILE, { month, calls: 0, byEndpoint: {} });
  if (meta.month !== month) meta = { month, calls: 0, byEndpoint: {} };
  meta.calls++;
  const f = family(p);
  const e = (meta.byEndpoint[f] ??= { calls: 0, last: 0 });
  e.calls++;
  e.last = Date.now();
  writeJson(META_FILE, meta);
  // Shared counter (all instances), so the docs page shows the real month-to-date total.
  return firestoreOn() ? fsBump(COL.meta, `cg-${month}`, ["calls", `by.\`${f}\``], [`last.\`${f}\``]).catch(() => {}) : Promise.resolve();
}
/** Month-to-date usage across every instance (Firestore), falling back to this instance's file. */
export async function cgMetaShared(): Promise<Meta> {
  const month = new Date().toISOString().slice(0, 7);
  if (firestoreOn()) {
    try {
      const m = (await fsGetMap(COL.meta, `cg-${month}`)) as { calls?: number; by?: Record<string, number>; last?: Record<string, number> } | null;
      if (m) {
        const byEndpoint: Meta["byEndpoint"] = {};
        for (const [k, v] of Object.entries(m.by ?? {})) fold(byEndpoint, k, v, m.last?.[k] ?? 0);
        return { month, calls: m.calls ?? 0, byEndpoint };
      }
    } catch {}
  }
  return cgMeta();
}
/** Counter keys from earlier versions of the app (the contract lookup was keyed per mint) fold into today's families. */
function fold(into: Meta["byEndpoint"], key: string, calls: number, last: number) {
  const k = key.replace(/^\/coins\/\{id\}\/contract\/.*$/, "/coins/solana/contract/{mint}");
  const e = (into[k] ??= { calls: 0, last: 0 });
  e.calls += calls;
  e.last = Math.max(e.last, last);
}
export function cgMeta(): Meta {
  const month = new Date().toISOString().slice(0, 7);
  return meta ?? readJson<Meta>(META_FILE, { month, calls: 0, byEndpoint: {} });
}

let budgetSeen: { at: number; calls: number } = { at: 0, calls: 0 };
/** Throws once this month's calls reach the budget. The shared count is re-read at most once a minute. */
async function checkBudget() {
  if (Date.now() - budgetSeen.at > 60_000) {
    const m = await cgMetaShared().catch(() => cgMeta());
    budgetSeen = { at: Date.now(), calls: m.calls };
  }
  if (budgetSeen.calls >= MONTHLY_BUDGET) throw new CgError("budget", `Coingecko monthly budget of ${MONTHLY_BUDGET} calls reached`);
}

async function fetchOnce(p: string): Promise<unknown> {
  let delay = 1000;
  await checkBudget();
  for (let attempt = 0; ; attempt++) {
    await acquire();
    let res: Response;
    try {
      await record(p);
      res = await fetch(BASE + p, {
        headers: { [DEMO ? "x-cg-demo-api-key" : "x-cg-pro-api-key"]: KEY, accept: "application/json" },
        signal: AbortSignal.timeout(12_000),
      });
    } catch (e) {
      release();
      if (attempt >= 3) throw e;
      await sleep(delay + Math.random() * 300);
      delay *= 2;
      continue;
    }
    release();
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      const ra = Number(res.headers.get("retry-after"));
      await sleep((Number.isFinite(ra) && ra > 0 ? ra * 1000 : delay) + Math.random() * 300);
      delay *= 2;
      continue;
    }
    throw new CgError(res.status === 404 ? "not-found" : res.status === 429 ? "rate" : res.status === 400 ? "bad-request" : "unavailable", `Coingecko ${res.status} on ${family(p)}`);
  }
}

/** GET a Coingecko path (starting with "/"), cached for `ttlSec`. */
export async function cg<T>(p: string, ttlSec: number): Promise<CgResult<T>> {
  // Keyless judge path: DEMO_FIXTURES=1 answers from recorded real responses (fixtures/coingecko.json), never the network.
  if (fixturesOn()) {
    const f = fixtureFor(p);
    if (!f) throw new Error("Not covered by the recorded fixtures");
    return { data: f.data as T, fetchedAt: f.fetchedAt, stale: false };
  }
  const hit = await cacheGet<T>("cg", p, ttlSec * 1000);
  if (hit && Date.now() - hit.fetchedAt < ttlSec * 1000) return { data: hit.data, fetchedAt: hit.fetchedAt, stale: false };
  if (!KEY) {
    if (hit) return { data: hit.data, fetchedAt: hit.fetchedAt, stale: true };
    throw new CgError("key-missing", "COINGECKO_API_KEY is not set");
  }
  const running = pending.get(p) as Promise<CgResult<T>> | undefined;
  if (running) return running;
  const job = (async () => {
    try {
      const data = (await fetchOnce(p)) as T;
      recordFixture(p, data);
      const e = await cacheSet("cg", p, data);
      return { data, fetchedAt: e.fetchedAt, stale: false };
    } catch (err) {
      if (hit) return { data: hit.data, fetchedAt: hit.fetchedAt, stale: true };
      throw err;
    } finally {
      pending.delete(p);
    }
  })();
  pending.set(p, job as Promise<CgResult<unknown>>);
  return job;
}

/** Same as cg() but never throws: returns null data on failure. */
export async function cgSafe<T>(p: string, ttlSec: number): Promise<CgResult<T | null>> {
  try {
    return await cg<T>(p, ttlSec);
  } catch (e) {
    return { data: null, fetchedAt: 0, stale: true, error: e instanceof CgError ? e.kind : "unavailable" };
  }
}

export const TTL = {
  price: 120,
  rwa: 24 * 3600,
  rwaMarkets: 300,
  coin: 6 * 3600,
  tickers: 60 * 60,
  chart: 24 * 3600,
  range: 24 * 3600,
  history: 365 * 24 * 3600,
  tokenInfo: 24 * 3600,
  pools: 45 * 60,
  onchainPrice: 5 * 60,
  search: 3600,
  key: 3600,
};
