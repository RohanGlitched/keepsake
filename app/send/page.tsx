import type { Metadata } from "next";
import { viewer } from "@/lib/views";
import { BASKETS, PRACTICE } from "@/lib/catalogue";
import { getPriceBook, priceIn } from "@/lib/market";
import SendFlow from "./SendFlow";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Send a gift" };

export default async function SendPage({ searchParams }: { searchParams: Promise<{ basket?: string; cur?: string }> }) {
  const sp = await searchParams;
  const { fiat, country } = await viewer(sp.cur);
  const book = await getPriceBook();
  const baskets = BASKETS.map((b) => {
    const p = PRACTICE[b.id];
    return { id: b.id, plain: b.plain, short: b.short, family: b.family, price: p ? priceIn(book, p.mirrors, fiat) : null, practice: Boolean(p) };
  });
  const usdc = priceIn(book, "usd-coin", fiat);
  const usdcUsd = priceIn(book, "usd-coin", "usd");
  return (
    <section className="section" style={{ paddingTop: 36 }}>
      <div className="wide">
        <SendFlow
          baskets={baskets}
          fiat={fiat}
          country={country}
          rate={usdc && usdcUsd ? usdc / usdcUsd : null}
          initialBasket={BASKETS.some((b) => b.id === sp.basket) ? sp.basket! : "sp500"}
          fetchedAt={book.fetchedAt}
        />
      </div>
    </section>
  );
}
