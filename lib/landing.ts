import "server-only";
import { getChart, lttb, getPriceBook, priceIn, type PriceBook } from "./market";

export type Line = { values: number[]; times: number[] };

/** A year of daily prices for one token in one currency, thinned to `n` points. */
export async function line(cgId: string, fiat: string, n = 96): Promise<Line> {
  const s = await getChart(cgId, fiat, 365);
  const pts = s.points.length > n ? lttb(s.points, n) : s.points;
  return { values: pts.map((p) => p[1]), times: pts.map((p) => p[0]) };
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
