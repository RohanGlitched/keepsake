import "server-only";
import { getChart, getPriceBook } from "./market";
import { buildSeries, yearOf, type TmSeries, tmAsset } from "./tm";
import { cacheGet, cacheSet } from "./cache";
import { CONVERTED_NOTE } from "./fiat";

/**
 * THE baseline: one year of daily prices for one Coingecko id in one currency and in dollars, ending in ONE live point from a
 * single /simple/price row, captured once per window and shared by every instance (memory, disk, Firestore). The home hero,
 * the gift pass, /g/sample, the time machine, the share card, the quote and the README numbers all read this one object, so
 * "the S&P 500 a year ago" is the same figure everywhere for the whole window. `capturedAt` says when; `givenOn` is the day the
 * year starts. A currency without Coingecko history gets the dollar series at today's rate, labelled `converted`.
 */
export const BASELINE_HOURS = 6;
const WINDOW_MS = BASELINE_HOURS * 3_600_000;
const windowOf = (ms = Date.now()) => Math.floor(ms / WINDOW_MS);

export async function getSeriesFor(cgId: string, fiat: string, asset = cgId): Promise<TmSeries | null> {
  const f = fiat.toLowerCase();
  const key = `${cgId}:${f}:${windowOf()}`;
  const hit = await cacheGet<TmSeries>("baseline", key, WINDOW_MS);
  if (hit) return { ...hit.data, asset };

  const [l, u, book] = await Promise.all([getChart(cgId, f, 365), f === "usd" ? null : getChart(cgId, "usd", 365), getPriceBook()]);
  const us = u ?? l;
  const row = book.prices[cgId];
  const t = row?.last_updated_at ? row.last_updated_at * 1000 : book.fetchedAt;
  const now = row && row[f] > 0 && row.usd > 0 ? { t, local: row[f], usd: row.usd } : null;
  const converted = l.converted ? { note: CONVERTED_NOTE, rate: l.converted.rate } : undefined;
  const s = buildSeries(asset, f, l.points, us.points, now, Math.min(l.fetchedAt, us.fetchedAt), l.stale || us.stale || book.stale, { converted, capturedAt: Date.now() });
  if (s.times.length <= 30) return null;
  if (!s.stale) await cacheSet("baseline", key, s).catch(() => {});
  return s;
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
