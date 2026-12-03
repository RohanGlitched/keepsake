import "server-only";
import { getChart, getPriceBook } from "./market";
import { buildSeries, type TmSeries, tmAsset } from "./tm";

/**
 * A year of daily prices for one Coingecko id in one currency and in dollars, ending in ONE live point taken from a
 * single /simple/price row (both currencies together). Today's partial day is dropped from both daily series.
 */
export async function getSeriesFor(cgId: string, fiat: string, asset = cgId): Promise<TmSeries | null> {
  const f = fiat.toLowerCase();
  const [l, u, book] = await Promise.all([getChart(cgId, f, 365), f === "usd" ? null : getChart(cgId, "usd", 365), getPriceBook()]);
  const us = u ?? l;
  const row = book.prices[cgId];
  const t = row?.last_updated_at ? row.last_updated_at * 1000 : book.fetchedAt;
  const now = row && row[f] > 0 && row.usd > 0 ? { t, local: row[f], usd: row.usd } : null;
  const s = buildSeries(asset, f, l.points, us.points, now, Math.min(l.fetchedAt, us.fetchedAt), l.stale || us.stale || book.stale);
  return s.times.length > 30 ? s : null;
}

export async function getTmSeries(assetId: string, fiat: string): Promise<TmSeries | null> {
  const a = tmAsset(assetId);
  return a ? getSeriesFor(a.cg, fiat, a.id) : null;
}
