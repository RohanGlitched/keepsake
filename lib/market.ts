import "server-only";
import { cg, cgSafe, TTL } from "./cg";
import { allCgIds } from "./catalogue";
import { FIAT_CODES, hasHistory, CONVERTED_NOTE } from "./fiat";

export type PriceBook = { prices: Record<string, Record<string, number>>; fetchedAt: number; stale: boolean };

/** One call prices the whole catalogue in every fiat currency (SPEC 5.2). */
export async function getPriceBook(): Promise<PriceBook> {
  const ids = allCgIds().join(",");
  const r = await cgSafe<Record<string, Record<string, number>>>(
    `/simple/price?ids=${ids}&vs_currencies=${FIAT_CODES.join(",")}&include_24hr_change=true&include_last_updated_at=true&precision=full`,
    TTL.price,
  );
  return { prices: r.data ?? {}, fetchedAt: r.fetchedAt, stale: r.stale };
}

export const priceIn = (book: PriceBook, cgId: string, fiat: string) => book.prices[cgId]?.[fiat.toLowerCase()] ?? null;
export const change24h = (book: PriceBook, cgId: string, fiat: string) => book.prices[cgId]?.[`${fiat.toLowerCase()}_24h_change`] ?? null;

/** `converted` is set when the currency has no Coingecko history: the dollar series scaled at today's rate (lib/fiat.ts NO_HISTORY). */
export type Series = { points: [number, number][]; fetchedAt: number; stale: boolean; converted?: { rate: number; note: string; at: number } };

/** Local currency per dollar for a token today, from one /simple/price row (both prices from the same call). */
export async function todaysRate(cgId: string, fiat: string): Promise<{ rate: number; at: number } | null> {
  const book = await getPriceBook();
  const row = book.prices[cgId];
  const f = row?.[fiat.toLowerCase()], u = row?.usd;
  return f > 0 && u > 0 ? { rate: f / u, at: row.last_updated_at ? row.last_updated_at * 1000 : book.fetchedAt } : null;
}

async function convertedFrom(cgId: string, fiat: string, usd: Series): Promise<Series> {
  const r = await todaysRate(cgId, fiat);
  if (!r || !usd.points.length) return { points: [], fetchedAt: usd.fetchedAt, stale: usd.stale };
  return { points: usd.points.map(([t, v]) => [t, v * r.rate] as [number, number]), fetchedAt: usd.fetchedAt, stale: usd.stale, converted: { rate: r.rate, note: CONVERTED_NOTE, at: r.at } };
}

export async function getChart(cgId: string, fiat: string, days: number | "max" = 365): Promise<Series> {
  // Never ask Coingecko for a currency it refuses (400 invalid vs_currency): scale the dollar series instead.
  if (!hasHistory(fiat) && fiat.toLowerCase() !== "usd") return convertedFrom(cgId, fiat, await getChart(cgId, "usd", days));
  const r = await cgSafe<{ prices: [number, number][] }>(
    `/coins/${cgId}/market_chart?vs_currency=${fiat.toLowerCase()}&days=${days}&interval=daily`,
    TTL.chart,
  );
  return { points: r.data?.prices ?? [], fetchedAt: r.fetchedAt, stale: r.stale };
}

/** Price series from `fromSec` to now. Rounded to the UTC day so the cache is shared per (token, fiat, day). */
export async function getRange(cgId: string, fiat: string, fromSec: number): Promise<Series> {
  if (!hasHistory(fiat) && fiat.toLowerCase() !== "usd") return convertedFrom(cgId, fiat, await getRange(cgId, "usd", fromSec));
  const day = 86400;
  const from = Math.floor(fromSec / day) * day;
  const to = Math.ceil(Date.now() / 1000 / day) * day;
  const r = await cgSafe<{ prices: [number, number][] }>(
    `/coins/${cgId}/market_chart/range?vs_currency=${fiat.toLowerCase()}&from=${from}&to=${to}`,
    TTL.range,
  );
  return { points: r.data?.prices ?? [], fetchedAt: r.fetchedAt, stale: r.stale };
}

export type RwaToken = { id: string; symbol: string; name: string; platforms: Record<string, string>; issuer_details?: { id: string; name: string } };
export async function getRwa(rwaId: string) {
  return cgSafe<{ id: string; name: string; tokens: RwaToken[] }>(`/rwas/${rwaId}?tokens=true`, TTL.rwa);
}

export type RwaMarket = { id: string; name: string; asset_type: string; tokenized_market_data: { current_price: number; market_cap: number; total_volume: number } };
export async function getRwaMarkets() {
  return cgSafe<RwaMarket[]>(`/rwas/markets?per_page=100&page=1`, TTL.rwaMarkets);
}

export type CoinDetail = {
  id: string; symbol: string; name: string;
  image?: { small?: string; large?: string };
  detail_platforms?: Record<string, { decimal_place: number | null; contract_address: string }>;
  market_data?: { current_price?: Record<string, number>; ath?: Record<string, number> };
};
export async function getCoin(cgId: string) {
  return cgSafe<CoinDetail>(
    `/coins/${cgId}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`,
    TTL.coin,
  );
}

export type Ticker = {
  base: string; target: string; coin_id?: string; target_coin_id?: string; market: { name: string; identifier: string };
  converted_last: { usd: number }; converted_volume: { usd: number };
  bid_ask_spread_percentage: number | null; cost_to_move_up_usd?: number; cost_to_move_down_usd?: number;
  is_anomaly?: boolean; is_stale?: boolean; trust_score?: string | null;
};
export async function getTickers(cgId: string) {
  return cgSafe<{ tickers: Ticker[] }>(`/coins/${cgId}/tickers?depth=true&order=volume_desc`, TTL.tickers);
}

export type TokenInfo = {
  address: string; name: string; symbol: string; decimals: number; coingecko_coin_id: string | null;
  gt_score: number | null; gt_verified?: boolean; categories?: string[];
  holders?: { count: number | null };
  mint_authority: string | null; freeze_authority: string | null; is_honeypot?: string | boolean;
  image_url?: string | null;
};
export async function getTokenInfo(mint: string) {
  const r = await cgSafe<{ data: { attributes: TokenInfo } }>(`/onchain/networks/solana/tokens/${mint}/info`, TTL.tokenInfo);
  return { ...r, data: r.data?.data?.attributes ?? null };
}

export type Pool = { address: string; name: string; reserve_in_usd: string; dex?: string; volume_usd?: { h24: string } };

export async function searchPools(query: string) {
  const r = await cgSafe<{ data: { attributes: Pool & { base_token_price_usd?: string }; relationships: { base_token: { data: { id: string } } } }[] }>(
    `/onchain/search/pools?query=${encodeURIComponent(query)}&network=solana&page=1`,
    TTL.search,
  );
  return r;
}

export async function getKeyUsage() {
  return cgSafe<{ plan: string; rate_limit_request_per_minute: number; monthly_call_credit: number; current_total_monthly_calls: number; current_remaining_monthly_calls: number }>(
    `/key`,
    TTL.key,
  );
}

// ---------- pure helpers (also used by tests) ----------

/** Largest-Triangle-Three-Buckets downsampling: keeps the shape of a series in `threshold` points. */
export function lttb(data: [number, number][], threshold: number): [number, number][] {
  if (threshold >= data.length || threshold < 3) return data.slice();
  const out: [number, number][] = [data[0]];
  const every = (data.length - 2) / (threshold - 2);
  let a = 0;
  for (let i = 0; i < threshold - 2; i++) {
    const s = Math.floor((i + 1) * every) + 1;
    const e = Math.min(Math.floor((i + 2) * every) + 1, data.length);
    let ax = 0, ay = 0;
    for (let j = s; j < e; j++) { ax += data[j][0]; ay += data[j][1]; }
    ax /= e - s || 1; ay /= e - s || 1;
    const rs = Math.floor(i * every) + 1;
    const re = Math.floor((i + 1) * every) + 1;
    let max = -1, pick = rs;
    for (let j = rs; j < re; j++) {
      const area = Math.abs((data[a][0] - ax) * (data[j][1] - data[a][1]) - (data[a][0] - data[j][0]) * (ay - data[a][1]));
      if (area > max) { max = area; pick = j; }
    }
    out.push(data[pick]);
    a = pick;
  }
  out.push(data[data.length - 1]);
  return out;
}

export function growth(points: [number, number][]) {
  if (points.length < 2) return null;
  const first = points[0][1];
  const last = points[points.length - 1][1];
  return { first, last, pct: (last / first - 1) * 100, fromTs: points[0][0], toTs: points[points.length - 1][0] };
}

export function median(xs: number[]) {
  const s = xs.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
