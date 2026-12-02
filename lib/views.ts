import "server-only";
import { cookies, headers } from "next/headers";
import { BASKETS, basketById, candidateByCgId, type Basket } from "./catalogue";
import { choose } from "./choose";
import { getChart, getPriceBook, getRwaMarkets, growth, lttb, priceIn, change24h, type PriceBook } from "./market";
import { fiatForCountry, isFiat } from "./fiat";
import { basketFor } from "./eligibility";
import { countryName } from "./fiat";

export async function viewer(searchCur?: string | null) {
  const h = await headers();
  const c = await cookies();
  const country = (h.get("x-vercel-ip-country") || c.get("keepsake.cc")?.value || "IN").toUpperCase();
  const cur = (searchCur && isFiat(searchCur) && searchCur) || c.get("keepsake.cur")?.value || fiatForCountry(country);
  return { country, fiat: (isFiat(cur) ? cur : "usd").toLowerCase() };
}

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
      const [sf, su] = await Promise.all([series(cand.cgId, fiat), fiat === "usd" ? null : series(cand.cgId, "usd", 2)]);
      const gf = growth(sf.raw);
      const gu = fiat === "usd" ? gf : growth(su?.raw ?? []);
      const el = basketFor(b, country, countryName(country));
      return {
        basket: { id: b.id, plain: b.plain, short: b.short, what: b.what, family: b.family },
        symbol: sym,
        cgId: cand.cgId,
        price: priceIn(book, cand.cgId, fiat),
        change24h: change24h(book, cand.cgId, fiat),
        series: sf.pts.map((p) => p[1]),
        yearPctFiat: gf?.pct ?? null,
        yearPctUsd: gu?.pct ?? null,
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
