import "server-only";
import { BASKETS, basketById, candidateByCgId, type Basket } from "./catalogue";
import { choose } from "./choose";
import { getChart, getPriceBook, getRwaMarkets, growth, lttb, priceIn, change24h, type PriceBook } from "./market";
import { isFiat, fiatForCountry } from "./fiat";
import { getSeriesFor } from "./timemachine";
import { yearOf } from "./tm";
import { basketFor } from "./eligibility";
import { countryName } from "./fiat";

/** The viewer, read from the route key the proxy picked ("fiat.COUNTRY[.basket]"), so pages stay static/ISR. */
export function viewerFrom(vc: string) {
  const [f, cc, basket] = decodeURIComponent(vc).split(".");
  const country = (cc || "IN").toUpperCase().slice(0, 2);
  // "auto" (gift pages): the viewer made no choice, so the gift's own recipient country decides; the IP country is the fallback.
  const auto = f === "auto";
  return { fiat: auto ? fiatForCountry(country) : f && isFiat(f) ? f.toLowerCase() : "usd", country, basket: basket || null, auto };
}

/** Pages are regenerated at most this often (seconds); the CDN serves the stored copy in between. */
export const ISR_SECONDS = 300;

export type ShelfItem = {
  basket: Pick<Basket, "id" | "plain" | "short" | "what" | "family">;
  symbol: string | null;
  cgId: string | null;
  price: number | null;
  change24h: number | null;
  series: number[];
  yearPctFiat: number | null;
  yearPctUsd: number | null;
  line: string;
  eligible: { ok: boolean; reason?: string };
  receiptHash: string | null;
};

async function series(cgId: string, fiat: string, n = 120) {
  const s = await getChart(cgId, fiat, 365);
  return { pts: lttb(s.points, n), raw: s.points, fetchedAt: s.fetchedAt, stale: s.stale };
}

export async function shelf(fiat: string, country: string): Promise<{ items: ShelfItem[]; book: PriceBook }> {
  const book = await getPriceBook();
  const items = await Promise.all(
    BASKETS.map(async (b): Promise<ShelfItem> => {
      const pick = await choose(b.id, 25, "IN").catch(() => null); // shelf shows the general pick; per-recipient pick happens at send
      const sym = pick?.receipt.chosen ?? null;
      const cand = b.candidates.find((c) => c.symbol === sym) ?? b.candidates[0];
      const [sf, ys] = await Promise.all([series(cand.cgId, fiat), getSeriesFor(cand.cgId, fiat)]);
      const yr = ys ? yearOf(ys) : null;
      const el = basketFor(b, country, countryName(country));
      return {
        basket: { id: b.id, plain: b.plain, short: b.short, what: b.what, family: b.family },
        symbol: sym,
        cgId: cand.cgId,
        price: priceIn(book, cand.cgId, fiat),
        change24h: change24h(book, cand.cgId, fiat),
        series: sf.pts.map((p) => p[1]),
        yearPctFiat: yr?.pctLocal ?? null,
        yearPctUsd: yr?.pctUsd ?? null,
        line: pick?.receipt.line ?? "Live pick unavailable right now.",
        eligible: el,
        receiptHash: pick?.hash ?? null,
      };
    }),
  );
  return { items, book };
}

export async function chartFor(cgId: string, fiat: string, n = 120) {
  return series(cgId, fiat, n);
}

export async function tokenizedContext(basketId: string) {
  const b = basketById(basketId);
  if (!b?.rwaId) return null;
  const m = await getRwaMarkets();
  const row = m.data?.find((r) => r.id === b.rwaId);
  return row ? { cap: row.tokenized_market_data.market_cap, name: row.name, fetchedAt: m.fetchedAt } : null;
}

export { candidateByCgId };
