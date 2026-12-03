import type { Metadata } from "next";
import Link from "next/link";
import TimeMachine from "@/components/site/TimeMachine";
import { PageHero, SectionHead, Fold } from "@/components/site/Ui";
import { asOf } from "@/components/Attr";
import { viewerFrom } from "@/lib/views";
import { getTmSeries } from "@/lib/timemachine";
import { fiatName } from "@/lib/fiat";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Gift time machine",
  description: "What would a gift of the S&P 500, NVIDIA, gold or Bitcoin from a year ago be worth today in your own currency? Real Coingecko history, no wallet needed.",
  openGraph: { images: [{ url: "/api/og?kind=tm", width: 1200, height: 630, alt: "Keepsake gift time machine" }] },
  twitter: { card: "summary_large_image", images: ["/api/og?kind=tm"] },
};

export default async function TimeMachinePage({ params }: { params: Promise<{ vc: string }> }) {
  const { fiat } = viewerFrom((await params).vc);
  const s = (await getTmSeries("sp", fiat)) ?? (await getTmSeries("sp", "usd"));
  return (
    <>
      <PageHero
        title="Gift time machine"
        lede={`Pick something to give, a date up to a year back and your currency. See what that gift would be worth today in ${s ? fiatName(s.fiat) : "your money"}, with the currency move shown on its own. No wallet and nothing to install.`}
      />
      <section className="k-sec" style={{ paddingTop: 8 }}>
        <div className="wide">
          {s ? <TimeMachine initial={s} asOf={asOf(s.fetchedAt) ?? ""} /> : (
            <div className="notice"><span>Prices are unavailable right now. Try again in a minute, or <Link href="/g/sample">open the sample gift</Link>.</span></div>
          )}
        </div>
      </section>
      <section className="k-sec alt">
        <div className="wide k-two top">
          <div>
            <SectionHead title="How this is worked out">The calculation is plain, and every price in it is a real daily price.</SectionHead>
            <ul className="k-ul">
              <li><strong>Worth today</strong> is the amount given, times today&apos;s price in your currency, divided by the price on the day it was given.</li>
              <li><strong>Change in dollars</strong> is the same sum in US dollars, so you can see how much of the change was your currency moving against the dollar.</li>
              <li>Prices fall as well as rise. When a gift would have lost value, it shows the lower number in the same place.</li>
            </ul>
          </div>
          <div>
            <Fold summary="Where the prices come from, and what they are">
              <p>Daily prices from Coingecko&apos;s <code>/coins/&#123;id&#125;/market_chart</code> call, asked for in your currency and in dollars, for the tokens Keepsake uses: SPYx for the S&amp;P 500, NVDAx for NVIDIA, XAUt for gold and cbBTC for Bitcoin. These are token prices, which follow the real asset closely but are not the index or the stock exchange price.</p>
              <p>This is a look back, not advice or a forecast. Keepsake in practice mode makes look-alike tokens, so no gift like this has actually been held.</p>
              <p><Link href="/docs/data">All data sources</Link></p>
            </Fold>
          </div>
        </div>
      </section>
    </>
  );
}
