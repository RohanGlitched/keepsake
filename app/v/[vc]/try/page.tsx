import type { Metadata } from "next";
import { viewerFrom } from "@/lib/views";
import { BASKETS, PRACTICE } from "@/lib/catalogue";
import { getPriceBook, priceIn } from "@/lib/market";
import TryFlow from "./TryFlow";

export const revalidate = 300;
export const metadata: Metadata = { title: "Try it without a wallet", description: "Make a practice gift, get its link and open it in a second tab in about 30 seconds. Nothing to install, nothing charged." };

export default async function TryPage({ params }: { params: Promise<{ vc: string }> }) {
  const { fiat, country } = viewerFrom((await params).vc);
  const book = await getPriceBook();
  const usdc = priceIn(book, "usd-coin", fiat);
  const usdcUsd = priceIn(book, "usd-coin", "usd");
  const baskets = BASKETS.filter((b) => PRACTICE[b.id] && ["sp500", "gold", "bitcoin"].includes(b.id)).map((b) => ({ id: b.id, plain: b.plain, short: b.short }));
  return (
    <section className="fl-page">
      <div className="col">
        <TryFlow baskets={baskets} fiat={fiat} country={country} rate={usdc && usdcUsd ? usdc / usdcUsd : null} />
      </div>
    </section>
  );
}
