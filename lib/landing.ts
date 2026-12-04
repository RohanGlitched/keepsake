import "server-only";
import { lttb, getPriceBook, priceIn, type PriceBook } from "./market";
import { getSeriesFor } from "./timemachine";

export type Line = {
  values: number[]; times: number[];
  /** The day the year starts (YYYY-MM-DD, UTC): print "given on <date>". Same on every page. */
  givenOn?: string;
  /** When the shared baseline was captured. */
  capturedAt?: number;
  /** Set (with the label to show) when the currency has no Coingecko history and the line is the dollar line at today's rate. */
  converted?: { note: string; rate: number } | null;
};

/**
 * A year of daily prices for one token in one currency, thinned to `n` points. It is the shared baseline series (lib/timemachine.ts),
 * so its first and last values give the same "a year ago" figure as the gift pass, the time machine and the cover.
 */
export async function line(cgId: string, fiat: string, n = 96): Promise<Line> {
  const s = await getSeriesFor(cgId, fiat);
  if (!s) return { values: [], times: [] };
  const pts: [number, number][] = s.times.map((t, i) => [t, s.local[i]]);
  const th = pts.length > n ? lttb(pts, n) : pts;
  return { values: th.map((p) => p[1]), times: th.map((p) => p[0]), givenOn: s.givenOn, capturedAt: s.capturedAt, converted: s.converted ?? null };
}

export const pctOf = (l: Line | null) => (l && l.values.length > 1 ? (l.values[l.values.length - 1] / l.values[0] - 1) * 100 : null);

/** Currency units per dollar on the first day of a line pair (same token in `fiat` and in USD). */
export const fxAtStart = (f: Line, u: Line) => (f.values[0] && u.values[0] ? f.values[0] / u.values[0] : null);

export const HOMES = [
  { cur: "inr", city: "Pune", name: "rupees", person: "Meera" },
  { cur: "aed", city: "Dubai", name: "dirhams", person: "Rhea" },
  { cur: "gbp", city: "London", name: "pounds", person: "Tom" },
  { cur: "ngn", city: "Lagos", name: "naira", person: "Ada" },
] as const;

export type { PriceBook };
export { getPriceBook, priceIn };
