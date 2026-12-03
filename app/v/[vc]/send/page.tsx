import type { Metadata } from "next";
import { viewerFrom } from "@/lib/views";
import { BASKETS, PRACTICE } from "@/lib/catalogue";
import { getPriceBook, priceIn } from "@/lib/market";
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
