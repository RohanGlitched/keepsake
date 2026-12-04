import type { Metadata } from "next";
import { viewerFrom } from "@/lib/views";
import { BASKETS, PRACTICE } from "@/lib/catalogue";
import { getPriceBook, priceIn } from "@/lib/market";
import Pass from "@/components/Pass";
import { line } from "@/lib/landing";
import TryFlow from "./TryFlow";

export const revalidate = 300;
export const metadata: Metadata = { title: "Try it without a wallet", description: "Make a practice gift, get its link and open it in a second tab in about 30 seconds. Nothing to install, nothing charged." };

export default async function TryPage({ params }: { params: Promise<{ vc: string }> }) {
  const { fiat, country } = viewerFrom((await params).vc);
  const book = await getPriceBook();
  const usdc = priceIn(book, "usd-coin", fiat);
  const usdcUsd = priceIn(book, "usd-coin", "usd");
  const baskets = BASKETS.filter((b) => PRACTICE[b.id] && ["sp500", "gold", "bitcoin"].includes(b.id)).map((b) => ({ id: b.id, plain: b.plain, short: b.short }));
  const sp = await line("sp500-xstock", fiat, 60).catch(() => null);
  const rate = usdc && usdcUsd ? usdc / usdcUsd : null;
  return (
    <section className="fl-page">
      <div className="col">
        <div className="pg top">
          <TryFlow baskets={baskets} fiat={fiat} country={country} rate={rate} />
          <aside className="pg-visual" aria-label="What your friend will see">
            {sp && sp.values.length > 4 ? <Pass asset="sp" name="S&P 500" pill="Practice" values={sp.values} times={sp.times} fiat={fiat} given={25 * (rate ?? 1)} forLine="For Maya, from you" autoplay /> : null}
            <span className="cap">This is the card your friend opens: the real price line for the last year, in their own currency.</span>
          </aside>
        </div>
      </div>
    </section>
  );
}
