// Recorded Coingecko responses, so a judge can run the app with no API key: `DEMO_FIXTURES=1 npm run dev`.
// Not server-only on purpose: the unit tests read it directly. Nothing here is invented; every entry is a real
// response captured from Coingecko's API (scripts/record-fixtures.mjs), trimmed to the fields the app reads,
// and the capture time is what every page shows as its "as of" time.
import fs from "node:fs";
import path from "node:path";

export const fixturesOn = () => process.env.DEMO_FIXTURES === "1";
const recording = () => process.env.CG_RECORD_FIXTURES === "1";

type Store = {
  capturedAt: number;
  /** /simple/price rows by Coingecko id, merged across every call (all fiats, xau, 24h change). */
  prices: Record<string, Record<string, number>>;
  /** Everything else, keyed by the request path without its from/to window. */
  entries: Record<string, unknown>;
};
const FILE = path.join(process.cwd(), "fixtures", "coingecko.json");
let store: Store | null = null;

function load(): Store {
  if (store) return store;
  try {
    store = JSON.parse(fs.readFileSync(FILE, "utf8")) as Store;
  } catch {
    store = { capturedAt: 0, prices: {}, entries: {} };
  }
  return store;
}

const ids = (p: string) => (new URL("http://x" + p).searchParams.get("ids") ?? "").split(",").filter(Boolean);
const key = (p: string) => p.replace(/([?&])(from|to)=\d+/g, "$1").replace(/[?&]+$/, "").replace(/\?&/, "?").replace(/&&/g, "&");

/** What the recorded data answers for a path, or null when the fixture set doesn't cover it. */
export function fixtureFor(p: string): { data: unknown; fetchedAt: number } | null {
  const s = load();
  const fetchedAt = s.capturedAt;
  if (p.startsWith("/simple/price?")) {
    const out: Record<string, Record<string, number>> = {};
    for (const id of ids(p)) if (s.prices[id]) out[id] = s.prices[id];
    return Object.keys(out).length ? { data: out, fetchedAt } : null;
  }
  const direct = s.entries[key(p)];
  if (direct !== undefined) return { data: direct, fetchedAt };
  // A date-range chart is cut from the recorded daily year, so it is honest about being daily.
  const m = /^\/coins\/([^/]+)\/market_chart\/range\?vs_currency=([a-z]+)&from=(\d+)&to=(\d+)/.exec(p);
  if (m) {
    const year = s.entries[`/coins/${m[1]}/market_chart?vs_currency=${m[2]}&days=365&interval=daily`] as { prices?: [number, number][] } | undefined;
    if (year?.prices) return { data: { prices: year.prices.filter((q) => q[0] >= Number(m[3]) * 1000 && q[0] <= Number(m[4]) * 1000) }, fetchedAt };
  }
  return null;
}

const KEEP_TICKER = ["base", "target", "coin_id", "target_coin_id", "bid_ask_spread_percentage", "cost_to_move_up_usd", "cost_to_move_down_usd", "is_anomaly", "is_stale", "trust_score"] as const;

function trim(p: string, data: unknown): unknown {
  const d = data as Record<string, unknown>;
  if (/^\/coins\/[^/]+\/market_chart\?/.test(p)) return { prices: d.prices };
  if (/^\/coins\/[^/]+\/tickers\?/.test(p)) {
    const t = (d.tickers as Record<string, unknown>[]) ?? [];
    return {
      tickers: t.map((x) => {
        const o: Record<string, unknown> = {};
        for (const k of KEEP_TICKER) if (x[k] !== undefined) o[k] = x[k];
        const mk = x.market as { name?: string; identifier?: string } | undefined;
        o.market = { name: mk?.name ?? "", identifier: mk?.identifier ?? "" };
        o.converted_last = { usd: (x.converted_last as { usd?: number } | undefined)?.usd ?? 0 };
        o.converted_volume = { usd: (x.converted_volume as { usd?: number } | undefined)?.usd ?? 0 };
        return o;
      }),
    };
  }
  if (/^\/coins\/solana\/contract\//.test(p)) {
    return { id: d.id, symbol: d.symbol, name: d.name, market_cap_rank: d.market_cap_rank, categories: d.categories, detail_platforms: d.detail_platforms };
  }
  if (/^\/coins\/[^/?]+\?/.test(p)) {
    const md = d.market_data as { current_price?: unknown; ath?: unknown } | undefined;
    return { id: d.id, symbol: d.symbol, name: d.name, image: d.image, detail_platforms: d.detail_platforms, categories: d.categories, market_cap_rank: d.market_cap_rank, market_data: { current_price: md?.current_price, ath: md?.ath } };
  }
  return data;
}

/** Recording hook, used only by scripts/record-fixtures.mjs through CG_RECORD_FIXTURES=1. Never runs in production. */
export function recordFixture(p: string, data: unknown): void {
  if (!recording() || fixturesOn()) return;
  const s = load();
  s.capturedAt = Date.now();
  if (p.startsWith("/simple/price?")) {
    const rows = data as Record<string, Record<string, number>>;
    for (const id of Object.keys(rows)) s.prices[id] = { ...(s.prices[id] ?? {}), ...rows[id] };
  } else if (!/\/market_chart\/range\?/.test(p)) {
    s.entries[key(p)] = trim(p, data);
  }
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(s));
}
