import "server-only";
import { getChart, getPriceBook } from "./market";
import { buildSeries, yearOf, type TmSeries, tmAsset } from "./tm";
import { cacheGet, cacheSet } from "./cache";
import { CONVERTED_COPY, CONVERTED_NOTE, hasHistory } from "./fiat";

/**
 * THE baseline, built from ONE moment per read:
 *  - the daily history is the only thing cached (per Coingecko id, currency and UTC day, shared across instances), and every
 *    currency's history is cut to the same first day (`firstDay`), so "given on" is the same date in every currency;
 *  - a currency without Coingecko history is the dollar history times today's rate (`converted`), so it shares the dollar capture;
 *  - the last point is ALWAYS the live /simple/price row (two minutes fresh), appended on every read, so the year's "now" is the
 *    same price the quote, the gift value and the cash-out card use.
 * The home hero, the gift pass, /g/sample, the time machine, the cover and the quote all read this, so one year figure appears everywhere.
 */
const DAY = 86_400_000;
/** The first day every series starts on: 364 days before today (UTC). A chart cached up to a day ago starts on or before it. */
export const firstDay = (now = Date.now()) => (Math.floor(now / DAY) - 364) * DAY;

type History = { points: [number, number][]; fetchedAt: number };

/** Daily points for one id and currency from `firstDay` on, cached for the UTC day. Never cached when Coingecko failed or served stale. */
async function dailyHistory(cgId: string, f: string): Promise<{ h: History; stale: boolean }> {
  const day = Math.floor(Date.now() / DAY);
  const key = `${cgId}:${f}:${day}`;
  const hit = await cacheGet<History>("hist", key, DAY);
  if (hit) return { h: hit.data, stale: false };
  const c = await getChart(cgId, f, 365);
  const from = firstDay();
  const points = c.points.filter((p) => p[0] >= from);
  const h = { points, fetchedAt: c.fetchedAt };
  if (points.length > 30 && !c.stale) await cacheSet("hist", key, h).catch(() => {});
  return { h, stale: c.stale };
}

export async function getSeriesFor(cgId: string, fiat: string, asset = cgId): Promise<TmSeries | null> {
  const f = fiat.toLowerCase();
  const conv = f !== "usd" && !hasHistory(f);
  const [u, l, book] = await Promise.all([dailyHistory(cgId, "usd"), f === "usd" || conv ? null : dailyHistory(cgId, f), getPriceBook()]);
  const row = book.prices[cgId];
  const t = row?.last_updated_at ? row.last_updated_at * 1000 : book.fetchedAt;
  const now = row && row[f] > 0 && row.usd > 0 ? { t, local: row[f], usd: row.usd } : null;
  let local = (l ?? u).h.points;
  let converted: { note: string; rate: number; copy: string } | undefined;
  if (conv) {
    if (!now) return null;
    const rate = now.local / now.usd;
    local = u.h.points.map(([ts, v]) => [ts, v * rate] as [number, number]);
    converted = { note: CONVERTED_NOTE, rate, copy: CONVERTED_COPY };
  }
  const s = buildSeries(asset, f, local, u.h.points, now, Math.min(u.h.fetchedAt, (l ?? u).h.fetchedAt), u.stale || (l?.stale ?? false) || book.stale, { converted, capturedAt: now?.t ?? Date.now() });
  return s.times.length > 30 ? s : null;
}

export async function getTmSeries(assetId: string, fiat: string): Promise<TmSeries | null> {
  const a = tmAsset(assetId);
  return a ? getSeriesFor(a.cg, fiat, a.id) : null;
}

/** The one "a year ago" answer for a token in a currency (see yearOf): percentages, start and end prices, `givenOn`, `capturedAt`, `converted`. */
export async function getBaseline(cgId: string, fiat: string) {
  const s = await getSeriesFor(cgId, fiat);
  const y = s ? yearOf(s) : null;
  return s && y ? { cgId, fiat: s.fiat, ...y, series: s } : null;
}
