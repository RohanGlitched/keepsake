import "server-only";
import { cgSafe, TTL } from "./cg";
import { USDC_MINT, type Basket } from "./catalogue";
import { getRwa, median, todaysRate, type RwaToken, type Ticker } from "./market";
import { fiatName, hasHistory, CONVERTED_NOTE } from "./fiat";
import { getSeriesFor } from "./timemachine";
import { uiToRaw } from "./amount";
import { cacheGet, cacheSet } from "./cache";
import { fixturesOn } from "./cgfixtures";
import { depthOf, buildReference, fiatGapOf, selectOthers, type OtherPrice, type RefInputs, type Reference } from "./cgmath";

// Coingecko data the gift needs beyond the price book: the independent reference price, real
// Solana depth, "held by N people", hourly history, the currency gap, and the cost to cash out.
// Pure maths lives in lib/cgmath.ts so it can be tested without the network.

export { depthOf, buildReference, fiatGapOf } from "./cgmath";
export type { Reference, RefSource } from "./cgmath";

/* ------------------------------------------------------------------ reference book */

type Row = Record<string, number>;
/** The most other-issuer tokens priced in the one /simple/price call; selectOthers then filters, ranks by volume and keeps the best few. */
const OTHER_PRICE_CAP = 24;

/** Issuer tokens of the same asset that are NOT Solana tokens (so never a candidate) and not wrapped copies. */
export function otherIssuerTokens(rwaTokens: RwaToken[], excludeIds: Set<string>, candidateIssuers: string[] = []): { tokens: RwaToken[]; sameIssuerSkipped: string[] } {
  const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9 ]/g, " ").trim();
  const heads = candidateIssuers.map((c) => norm(c).split(/\s+/)[0]).filter((h) => h.length >= 4);
  const sameIssuer = (t: RwaToken) => {
    const n = norm(t.issuer_details?.name ?? "");
    return !!n && heads.some((h) => n.split(/\s+/)[0] === h);
  };
  const base = rwaTokens.filter((t) => !t.platforms?.solana && !/^wrapped-/.test(t.id) && !excludeIds.has(t.id) && Object.keys(t.platforms ?? {}).length > 0);
  const skipped = base.filter(sameIssuer);
  return { tokens: base.filter((t) => !sameIssuer(t)).slice(0, OTHER_PRICE_CAP), sameIssuerSkipped: skipped.map((t) => t.symbol.toUpperCase()) };
}

/** One /simple/price call for every other-chain issuer token of the basket (with 24h volume), plus bitcoin in usd, eur and xau. */
async function referenceBook(ids: string[]) {
  const uniq = Array.from(new Set(["bitcoin", ...ids])).sort();
  const r = await cgSafe<Record<string, Row>>(`/simple/price?ids=${uniq.join(",")}&vs_currencies=usd,eur,xau&include_24hr_vol=true`, 300);
  return r;
}

/** Marketwide RWA price per asset (all issuers, all chains), 5 minutes fresh. One call covers every basket. */
async function rwaAggregates() {
  const r = await cgSafe<{ id: string; tokenized_market_data?: { current_price?: number } }[]>(`/rwas/markets?per_page=100&page=1`, 300);
  return r;
}

export type BasketReference = Reference & { otherIssuers: string[]; sameIssuerSkipped?: string[] };

/**
 * The reference price for a basket, built only from sources that are not the Solana candidates
 * (the registry's all-issuers price includes them, so it is a displayed cross-check only):
 *  - the same asset issued by other companies on other chains (Coingecko prices them separately),
 *  - for gold, spot gold implied by bitcoin's price in USD and in XAU; for euros, EUR/USD implied by bitcoin.
 */
export async function referenceFor(b: Basket): Promise<BasketReference> {
  const candidateIds = new Set(b.candidates.map((c) => c.cgId));
  const rwa = b.rwaId ? await getRwa(b.rwaId) : null;
  const oi = rwa?.data ? otherIssuerTokens(rwa.data.tokens, candidateIds, b.candidates.map((c) => c.issuer)) : { tokens: [] as RwaToken[], sameIssuerSkipped: [] as string[] };
  const [aggs, book] = await Promise.all([b.rwaId ? rwaAggregates() : Promise.resolve(null), referenceBook(oi.tokens.map((t) => t.id))]);
  const px = book.data ?? {};
  const btc = px["bitcoin"];
  // Filter first (per-gram variants, stale quotes, no volume), then rank by volume and cap: see selectOthers.
  const label = (t: RwaToken) => (t.issuer_details?.name ? `${t.symbol.toUpperCase()} by ${t.issuer_details.name}` : t.symbol.toUpperCase());
  const priced: OtherPrice[] = oi.tokens.map((t) => ({ id: t.id, label: label(t), usd: px[t.id]?.usd ?? NaN, volUsd: px[t.id]?.usd_24h_vol ?? null }));
  const anchor = b.family === "gold" && btc?.usd && btc?.xau ? btc.usd / btc.xau : null;
  const others = selectOthers(priced, anchor);
  const inputs: RefInputs = {
    family: b.family,
    aggregateUsd: b.rwaId ? aggs?.data?.find((x) => x.id === b.rwaId)?.tokenized_market_data?.current_price ?? null : null,
    others: others.map((t) => ({ label: t.label, usd: t.usd })),
    btcUsd: btc?.usd ?? null,
    btcXau: btc?.xau ?? null,
    btcEur: btc?.eur ?? null,
    euro: b.id === "euros",
  };
  const ref = buildReference(inputs);
  if (oi.sameIssuerSkipped.length) ref.method += ` Skipped ${oi.sameIssuerSkipped.join(", ")}: the same issuer as a candidate, so not independent.`;
  return { ...ref, otherIssuers: others.map((t) => t.id), sameIssuerSkipped: oi.sameIssuerSkipped };
}

/* ------------------------------------------------------------------ depth, holders */

/** ±2% Solana depth for a token, from Coingecko's own ticker list (cost_to_move_up/down). */
export async function solanaDepth(cgId: string, mint: string) {
  const r = await cgSafe<{ tickers: Ticker[] }>(`/coins/${cgId}/tickers?depth=true&order=volume_desc`, TTL.tickers);
  if (!r.data) return { depthUsd: null as number | null, venues: 0, fetchedAt: r.fetchedAt };
  return { ...depthOf(r.data.tickers, mint), fetchedAt: r.fetchedAt };
}

export type Holders = { count: number | null; top10Pct: number | null; fetchedAt: number };
type InfoWithHolders = { data?: { attributes?: { holders?: { count?: number | null; distribution_percentage?: { top_10?: string } }; gt_score?: number | null } } };
/** "Held by N people", from the token info endpoint (GeckoTerminal data through Coingecko). */
export async function holdersOf(mint: string): Promise<Holders> {
  const r = await cgSafe<InfoWithHolders>(`/onchain/networks/solana/tokens/${mint}/info`, TTL.tokenInfo);
  const h = r.data?.data?.attributes?.holders;
  return { count: h?.count ?? null, top10Pct: h?.distribution_percentage?.top_10 != null ? Number(h.distribution_percentage.top_10) : null, fetchedAt: r.fetchedAt };
}

/* ------------------------------------------------------------------ hourly history */

export type Hourly = { points: [number, number][]; fetchedAt: number; stale: boolean; granularity: "hourly" | "daily" | "unknown"; converted?: { rate: number; note: string } };
/** Hourly prices for the last `days` (2 to 90) in a fiat currency, aligned to the hour so the cache is shared. */
export async function hourlyHistory(cgId: string, fiat: string, days = 14): Promise<Hourly> {
  const d = [7, 14, 30, 90].find((x) => x >= days) ?? 90; // snapped to four windows so the cache stays small
  const hour = 3600;
  const to = Math.floor(Date.now() / 1000 / hour) * hour;
  const from = to - d * 24 * hour;
  // A currency Coingecko has no history for is never asked for (that is a 400): the dollar hours are scaled at today's rate and labelled.
  if (!hasHistory(fiat) && fiat.toLowerCase() !== "usd") {
    const u = await hourlyHistory(cgId, "usd", days);
    const rate = await todaysRate(cgId, fiat);
    if (!rate || !u.points.length) return { ...u, points: [] };
    return { ...u, points: u.points.map(([t, v]) => [t, v * rate.rate] as [number, number]), converted: { rate: rate.rate, note: CONVERTED_NOTE } };
  }
  const r = await cgSafe<{ prices: [number, number][] }>(`/coins/${cgId}/market_chart/range?vs_currency=${fiat.toLowerCase()}&from=${from}&to=${to}`, 3600);
  const pts = r.data?.prices ?? [];
  let granularity: Hourly["granularity"] = "unknown";
  if (pts.length > 3) {
    const gap = median(pts.slice(1).map((p, i) => p[0] - pts[i][0])) ?? 0;
    granularity = gap <= 3600_000 * 1.5 ? "hourly" : "daily";
  }
  return { points: pts, fetchedAt: r.fetchedAt, stale: r.stale, granularity };
}

/* ------------------------------------------------------------------ the currency gap */

export type FiatGap = {
  fiat: string;
  yearPctFiat: number | null;
  yearPctUsd: number | null;
  /** Change in local currency per US dollar over the year. Positive means the local currency weakened. */
  fxMovePct: number | null;
  sentence: string | null;
  from: number | null;
  to: number | null;
  /** Set (to "converted at today's rate") when the currency has no Coingecko history: the year is the dollar series scaled, so there is no currency gap to explain. */
  converted?: string;
  /** The shared baseline's "given on" day (YYYY-MM-DD, UTC) and capture time: print "given on <date>". */
  givenOn?: string;
  capturedAt?: number;
};

/** "+11.7% in Indian rupee terms vs +7.9% in US dollar terms, because the Indian rupee weakened 3.5%". */
export async function fiatGap(cgId: string, fiat: string): Promise<FiatGap> {
  const f = fiat.toLowerCase();
  const s = await getSeriesFor(cgId, f);
  if (!s) return fiatGapOf(f, fiatName(f), [], []);
  const g = fiatGapOf(f, fiatName(f), s.times.map((t, i) => [t, s.local[i]]), s.times.map((t, i) => [t, s.usd[i]]));
  const stamp = { givenOn: s.givenOn, capturedAt: s.capturedAt };
  // A converted series (no Coingecko history for this currency) has a flat exchange rate by construction: no currency story from it.
  if (s.converted) return { ...g, ...stamp, sentence: null, fxMovePct: null, converted: s.converted.note };
  // If the exchange rate the series implies disagrees with the live one, say nothing about the currency rather than something wrong.
  return s.rateOk ? { ...g, ...stamp } : { ...g, ...stamp, sentence: null };
}

/* ------------------------------------------------------------------ cashing out */

const JUP = "https://lite-api.jup.ag/swap/v1";
export type CashOut = { usd: number; tokenUi: number; receiveUsd: number; costPct: number; route: string; impactPct: number; fetchedAt: number } | null;

/**
 * What selling `usd` worth of a token back to USDC would return right now: a real Jupiter quote in the
 * sell direction (read only, nothing is sent), measured against the token's own Coingecko price.
 */
export async function cashOutCost(mint: string, decimals: number, multiplier: number, cgUsdPrice: number | null, usd: number): Promise<CashOut> {
  if (mint === USDC_MINT) return { usd, tokenUi: usd, receiveUsd: usd, costPct: 0, route: "no swap", impactPct: 0, fetchedAt: Date.now() };
  if (!cgUsdPrice || cgUsdPrice <= 0) return null;
  // Keyless demo: no live Jupiter quote against recorded prices. Sold at the recorded price, no swap cost claimed.
  if (fixturesOn()) return { usd, tokenUi: usd / cgUsdPrice, receiveUsd: usd, costPct: 0, route: "recorded price, no live swap", impactPct: 0, fetchedAt: Date.now() };
  const tokenUi = usd / cgUsdPrice;
  const raw = uiToRaw(tokenUi, decimals, multiplier);
  if (raw <= 0n) return null;
  const key = `${mint}:${raw}`;
  type Q = { outAmount: string; priceImpactPct: string; routePlan: { swapInfo: { label: string } }[] };
  const hit = await cacheGet<Q>("jup-sell", key, 60_000);
  let q = hit && Date.now() - hit.fetchedAt < 60_000 ? hit.data : null;
  let fetchedAt = hit?.fetchedAt ?? 0;
  if (!q) {
    try {
      const res = await fetch(`${JUP}/quote?inputMint=${mint}&outputMint=${USDC_MINT}&amount=${raw}&slippageBps=50&swapMode=ExactIn`, { signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        q = (await res.json()) as Q;
        fetchedAt = (await cacheSet("jup-sell", key, q)).fetchedAt;
      }
    } catch {
      /* use stale below */
    }
    if (!q && hit) q = hit.data;
  }
  if (!q?.outAmount) return null;
  const receiveUsd = Number(q.outAmount) / 1e6;
  return {
    usd, tokenUi, receiveUsd, costPct: (1 - receiveUsd / usd) * 100,
    route: Array.from(new Set(q.routePlan.map((r) => r.swapInfo.label))).join(" + "),
    impactPct: Number(q.priceImpactPct) * 100, fetchedAt,
  };
}
