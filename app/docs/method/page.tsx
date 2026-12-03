import type { Metadata } from "next";
import Link from "next/link";
import { choose } from "@/lib/choose";
import { RULE, MIN_DEPTH_USD, DEPTH_MULT, MAX_COST_PCT, MAX_IMPACT_PCT, TIE_PCT } from "@/lib/pick";
import ReceiptLine from "@/components/ReceiptLine";
import { DocHead, Cite } from "@/components/site/Ui";

export const metadata: Metadata = { title: "Method", description: "How Keepsake makes every number on a gift, and how it chooses a token." };
export const revalidate = 600;

export default async function Method() {
  const nv = await choose("nvidia", 25, "IN").catch(() => null);
  return (
    <>
      <DocHead title="Method" lede="Every figure on a gift page has one source and one formula. This page writes them down, so you can check any number yourself." />

      <h2>The numbers on a gift</h2>
      <table className="data-table">
        <thead><tr><th>You see</th><th>It is</th><th>Source</th></tr></thead>
        <tbody>
          <tr><td data-label="">Worth today</td><td data-label="It is">Tokens held, times the token&apos;s price in your currency right now.</td><td data-label="Source"><code>/simple/price</code></td></tr>
          <tr><td data-label="">Given on {"{date}"}</td><td data-label="It is">The same tokens at the price on the day they were given, in your currency.</td><td data-label="Source"><code>/market_chart/range</code></td></tr>
          <tr><td data-label="">Change in your currency</td><td data-label="It is">Worth today divided by given, minus one. Includes any move in your currency against the dollar.</td><td data-label="Source">both of the above</td></tr>
          <tr><td data-label="">Change in dollars</td><td data-label="It is">The same sum in US dollars, so you can see how much of a change was the currency.</td><td data-label="Source">same calls, <code>usd</code></td></tr>
          <tr><td data-label="">The engraved line</td><td data-label="It is">Up to a year of daily prices. The line is drawn lightly smoothed; touch it and you read the raw daily price.</td><td data-label="Source"><code>/market_chart</code></td></tr>
          <tr><td data-label="">If given a year ago</td><td data-label="It is">The first day of that 365-day line, carried to today. A sample, labelled as one.</td><td data-label="Source"><code>/market_chart</code></td></tr>
        </tbody>
      </table>
      <div className="notice"><span><b>Falls are shown.</b> A gift can be worth less than it was given. The page shows the lower number in the same size and the same place as a gain, and never rounds it away.</span></div>
      <p>If a Coingecko call fails, the page shows the last good value with its time, marked as such. It never fills a gap with an invented number.</p>

      <h2 id="receipts">How a token is chosen</h2>
      <p>Several companies issue tokens that track the same asset. Keepsake keeps its own short list of tokens it has reviewed for each asset, checks each one against Coingecko&apos;s tokenized-asset registry, measures it live, and keeps a receipt of how the choice was made. Where only one token passes, or an asset has only one token (Bitcoin, Euros, Dollars), there is no choice to make and the receipt says so.</p>
      <ul className="k-ul">
        <li><strong>Who is a candidate.</strong> Tokens on our reviewed list that Coingecko&apos;s registry also lists for the asset, whose listing matches the token&apos;s address and decimals, that GeckoTerminal does not flag, whose issuer terms we have read, that are not paused, and that the person you give to may hold.</li>
        <li><strong>Reference price.</strong> Built only from prices that are not candidates: the same asset issued by other companies on other chains, and for gold, spot gold implied by bitcoin. Coingecko&apos;s all-issuers asset price includes the Solana tokens, so it is shown as a cross-check and left out of the median. Bitcoin, Euros and Dollars each have one source (bitcoin itself, the euro rate implied by bitcoin, the 1:1 dollar peg), and the receipt says that. Tokens in the registry that we have not reviewed are listed with the reason and never picked.</li>
        <li><strong>Cost.</strong> What a live Jupiter quote would pay per token for the gift amount, against the reference. More than {MAX_COST_PCT}% over is dropped, and so is a price impact over {MAX_IMPACT_PCT}%.</li>
        <li><strong>Depth.</strong> Solana markets must hold at least {DEPTH_MULT} times the gift within 2% of the price, counted over the token&apos;s own pools only (never under ${MIN_DEPTH_USD.toLocaleString("en")}), so the recipient can sell without moving it.</li>
        <li><strong>Ties.</strong> Within {TIE_PCT}%, the deeper market wins, then the token with more holders.</li>
        <li><strong>Proof.</strong> The whole record is hashed with SHA-256 and the hash is written into the gift on chain. Anyone can recompute it from the receipt page.</li>
      </ul>
      <details className="k-fold"><summary>The rule, word for word</summary><div className="k-fold-body"><p>{RULE}</p></div></details>
      <h3>Today, live: the pick for NVIDIA, $25</h3>
      {nv ? <ReceiptLine receipt={nv.receipt} hash={nv.hash} /> : <p>The live comparison is unavailable right now. Try again in a minute.</p>}
      <p>Keepsake uses this choice quietly inside the gift. It is a safeguard, not the product: the person opening a gift sees one plain line saying why, and the full numbers are on the receipt page. <Link href="/docs/data">See the data sources</Link>.</p>

      <h2>What Keepsake does not do</h2>
      <ul className="k-ul">
        <li>It does not predict prices or suggest what to buy.</li>
        <li>It does not hide fees: the fee and postage are shown before you send.</li>
        <li>It does not call a gift safe. It says what is true: the date lock, the sender&apos;s right to cancel, and the powers token issuers keep. <Link href="/safety">Safety in plain words</Link>.</li>
      </ul>
      <Cite />
    </>
  );
}
