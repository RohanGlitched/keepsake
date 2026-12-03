import "server-only";
import { getChart } from "./market";
import { alignSeries, type TmSeries, tmAsset } from "./tm";

/** A year of daily prices for one asset in one currency and in dollars (cached by the Coingecko layer). */
export async function getTmSeries(assetId: string, fiat: string): Promise<TmSeries | null> {
  const a = tmAsset(assetId);
  if (!a) return null;
  const [l, u] = await Promise.all([getChart(a.cg, fiat, 365), fiat === "usd" ? null : getChart(a.cg, "usd", 365)]);
  const us = u ?? l;
  const s = alignSeries(a.id, fiat, l.points, us.points, Math.min(l.fetchedAt, us.fetchedAt), l.stale || us.stale);
  return s.times.length > 30 ? s : null;
}
