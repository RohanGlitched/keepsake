// Gift time machine: the pure maths, shared by the page, the API, the share card and the browser.
import { formatPct } from "./fiat";

export type TmAsset = { id: "sp" | "nv" | "gold" | "btc"; basket: string; cg: string; name: string; short: string };
export const TM_ASSETS: TmAsset[] = [
  { id: "sp", basket: "sp500", cg: "sp500-xstock", name: "The S&P 500", short: "S&P 500" },
  { id: "nv", basket: "nvidia", cg: "nvidia-xstock", name: "NVIDIA", short: "NVIDIA" },
  { id: "gold", basket: "gold", cg: "tether-gold-tokens", name: "Gold", short: "Gold" },
  { id: "btc", basket: "bitcoin", cg: "coinbase-wrapped-btc", name: "Bitcoin", short: "Bitcoin" },
];
export const tmAsset = (id: string) => TM_ASSETS.find((a) => a.id === id) ?? null;

/**
 * Daily prices in one currency and in dollars, on the same days. The last point is "now": one live price in both
 * currencies from a single /simple/price call. `fetchedAt` is the time of that price (what pages show as "as of").
 */
export type TmSeries = {
  asset: string; fiat: string; times: number[]; local: number[]; usd: number[]; fetchedAt: number; stale: boolean;
  /** False when the exchange rate implied by the series disagrees with the live one by more than 1%: no gap sentence is shown then. */
  rateOk: boolean;
  /** When this series (the baseline every page shares) was captured. Pages say "as of" this. */
  capturedAt: number;
  /** The first day of the series as YYYY-MM-DD: the "given on" date of every "a year ago" figure. */
  givenOn: string;
  /** Set when the currency has no Coingecko history: the dollar series scaled at today's rate. Show `converted.note`; no currency-gap sentence is made from it. */
  converted?: { note: string; rate: number; copy?: string };
};
export type TmNow = { t: number; local: number; usd: number };
/** The implied exchange rate (local per dollar) may differ from the live one by at most this many percent. */
export const RATE_TOLERANCE_PCT = 1;

const day = (t: number) => Math.floor(t / 86_400_000);
/** A daily point sits at 00:00 UTC. A day whose first point is later than this is only an intraday tail of a cached chart. */
const MAX_INTRADAY_MS = 3 * 3_600_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The first point of every UTC day (a series may end with an intraday tail point; both series must pick by the same rule). */
function firstPerDay(p: [number, number][]) {
  const m = new Map<number, [number, number]>();
  for (const x of p) if (!m.has(day(x[0]))) m.set(day(x[0]), x);
  return m;
}

/**
 * Pair two daily series by UTC day, so one index means one date in both currencies, drop today's partial day from
 * both, and end the series with ONE live point (`now`: both prices from the same /simple/price row). The same rule
 * picks the point of a day in both series (the first one), and a day whose only point is an intraday tail (a chart cached
 * the day before ends with one) is dropped from both, so a dollar figure can never come from a different hour than the
 * local one. Every figure on every page comes from this one series, so the percentages cannot disagree.
 */
export function buildSeries(
  asset: string, fiat: string, a: [number, number][], u: [number, number][], now: TmNow | null, fetchedAt: number, stale: boolean,
  opts: { converted?: { note: string; rate: number; copy?: string }; capturedAt?: number } = {},
): TmSeries {
  const um = firstPerDay(u);
  const cutoff = day(now?.t ?? Date.now());
  const times: number[] = [], local: number[] = [], usd: number[] = [];
  for (const [d, [t, v]] of firstPerDay(a)) {
    const w = um.get(d);
    if (d >= cutoff || !w || !(v > 0) || !(w[1] > 0)) continue;
    if (t - d * 86_400_000 > MAX_INTRADAY_MS || w[0] - d * 86_400_000 > MAX_INTRADAY_MS) continue;
    times.push(t); local.push(v); usd.push(w[1]);
  }
  let rateOk = true;
  if (now && now.local > 0 && now.usd > 0) {
    if (times.length && fiat !== "usd" && !opts.converted) {
      const k = times.length - 1;
      rateOk = Math.abs(local[k] / usd[k] / (now.local / now.usd) - 1) * 100 <= RATE_TOLERANCE_PCT;
    }
    times.push(now.t); local.push(now.local); usd.push(now.usd);
    fetchedAt = now.t;
  }
  return { asset, fiat, times, local, usd, fetchedAt, stale, rateOk, capturedAt: opts.capturedAt ?? Date.now(), givenOn: times.length ? isoDay(times[0]) : "", converted: opts.converted };
}

/** The one "a year ago" answer: first day of the series against now. Home, quote, gift, time machine and cover all use it. */
export function yearOf(s: TmSeries) {
  const n = s.times.length - 1;
  if (n < 1) return null;
  return {
    pctLocal: (s.local[n] / s.local[0] - 1) * 100,
    pctUsd: (s.usd[n] / s.usd[0] - 1) * 100,
    // null for a converted currency: its exchange rate is flat by construction, so there is no currency move to report.
    fxMove: s.converted ? null : (s.local[n] / s.usd[n] / (s.local[0] / s.usd[0]) - 1) * 100,
    fromMs: s.times[0], toMs: s.times[n], asOf: s.fetchedAt, rateOk: s.rateOk,
    /** "Given on <date>": the first day of the year (YYYY-MM-DD, UTC), the same on every page. */
    givenOn: s.givenOn, capturedAt: s.capturedAt, converted: s.converted ?? null,
    startLocal: s.local[0], startUsd: s.usd[0], nowLocal: s.local[n], nowUsd: s.usd[n],
  };
}

export type TmResult = {
  startMs: number; endMs: number; given: number; worth: number;
  pctLocal: number; pctUsd: number;
  /** Change in the price of one dollar in the local currency (positive: the currency got weaker). */
  fxMove: number;
  gap: string | null;
};

const CURRENCY_WORD: Record<string, string> = {};
export function tmCompute(s: TmSeries, i: number, amount: number, curName: string): TmResult {
  const n = s.times.length - 1;
  const k = Math.max(0, Math.min(n - 1, i));
  const worth = amount * (s.local[n] / s.local[k]);
  const pctLocal = (s.local[n] / s.local[k] - 1) * 100;
  const pctUsd = (s.usd[n] / s.usd[k] - 1) * 100;
  const fxMove = (s.local[n] / s.usd[n] / (s.local[k] / s.usd[k]) - 1) * 100;
  let gap: string | null = null;
  if (s.fiat !== "usd" && s.rateOk && !s.converted) {
    if (Math.abs(pctLocal - pctUsd) < 0.5) gap = `${curName} held steady against the dollar over this time, so the number is almost the same in both.`;
    else if (fxMove > 0) gap = `In ${curName} the gift changed ${formatPct(pctLocal)}, in dollars ${formatPct(pctUsd)}. The gap is the ${curName} getting ${Math.abs(fxMove).toFixed(1)}% weaker against the dollar: a dollar asset is worth more of it.`;
    else gap = `In ${curName} the gift changed ${formatPct(pctLocal)}, in dollars ${formatPct(pctUsd)}. The gap is the ${curName} getting ${Math.abs(fxMove).toFixed(1)}% stronger against the dollar, which takes some of the gain away.`;
  }
  void CURRENCY_WORD;
  return { startMs: s.times[k], endMs: s.times[n], given: amount, worth, pctLocal, pctUsd, fxMove, gap };
}

/** The index of the first day at or after `ms`. */
export function indexFor(times: number[], ms: number) {
  const k = times.findIndex((t) => t >= ms - 43_200_000);
  return k < 0 ? Math.max(0, times.length - 2) : Math.min(k, times.length - 2);
}

/** A friendly default amount: about 25 dollars, in the local currency, to two significant figures. */
export function niceAmount(s: TmSeries, i = 0) {
  const raw = 25 * (s.local[i] / s.usd[i]);
  const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(raw)) - 1));
  return Math.max(1, Math.round(raw / p) * p);
}

/** Share link spec: asset-cur-YYYYMMDD-amount */
export function specOf(asset: string, cur: string, ms: number, amount: number) {
  const d = new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");
  return `${asset}-${cur.toLowerCase()}-${d}-${Math.round(amount)}`;
}
export function parseSpec(spec: string): { asset: string; cur: string; ms: number; amount: number } | null {
  const m = /^(sp|nv|gold|btc)-([a-z]{3,5})-(\d{8})-(\d{1,9})$/.exec(spec);
  if (!m) return null;
  const ms = Date.UTC(+m[3].slice(0, 4), +m[3].slice(4, 6) - 1, +m[3].slice(6, 8));
  const amount = +m[4];
  if (!(amount >= 1) || !isFinite(ms)) return null;
  return { asset: m[1], cur: m[2], ms, amount };
}
