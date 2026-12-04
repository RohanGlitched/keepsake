import type { Metadata } from "next";
import { viewerFrom } from "@/lib/views";
import { BASKETS, PRACTICE } from "@/lib/catalogue";
import { getPriceBook, priceIn } from "@/lib/market";
import { line } from "@/lib/landing";
import SendFlow from "./SendFlow";

export const revalidate = 300;
export const metadata: Metadata = { title: "Send a gift" };

export default async function SendPage({ params }: { params: Promise<{ vc: string }> }) {
  const { fiat, country, basket: qb } = viewerFrom((await params).vc);
  const sp = { basket: qb ?? undefined };
  const book = await getPriceBook();
  const baskets = BASKETS.map((b) => {
    const p = PRACTICE[b.id];
    return { id: b.id, plain: b.plain, short: b.short, family: b.family, price: p ? priceIn(book, p.mirrors, fiat) : null, practice: Boolean(p) };
  });
  // One year of daily prices per gift, the same line every pass draws. A missing one falls back to the 30-day line in the browser.
  const year: Record<string, number[]> = {};
  await Promise.all(baskets.filter((b) => b.practice).map(async (b) => {
    try { const l = await line(PRACTICE[b.id].mirrors, fiat, 60); if (l.values.length > 4) year[b.id] = l.values; } catch { /* fallback */ }
  }));
  const usdc = priceIn(book, "usd-coin", fiat);
  const usdcUsd = priceIn(book, "usd-coin", "usd");
  return (
    <section className="fl-page">
      <div className="wrap">
        <SendFlow
          baskets={baskets}
          fiat={fiat}
          country={country}
          rate={usdc && usdcUsd ? usdc / usdcUsd : null}
          initialBasket={BASKETS.some((b) => b.id === sp.basket) ? sp.basket! : "sp500"}
          fetchedAt={book.fetchedAt}
          year={year}
        />
      </div>
    </section>
  );
}
