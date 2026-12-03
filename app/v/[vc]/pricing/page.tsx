import type { Metadata } from "next";
import Link from "next/link";
import { viewerFrom } from "@/lib/views";
import { cgSafe } from "@/lib/cg";
import { cacheGet, cacheSet } from "@/lib/cache";
import { mainnetConn } from "@/lib/rpc";
import { formatFiat, fiatName } from "@/lib/fiat";
import Attr from "@/components/Attr";
import CurrencyPicker from "@/components/CurrencyPicker";
import { PageHero, SectionHead, Fold } from "@/components/site/Ui";

export const metadata: Metadata = { title: "Pricing", description: "Free to send. 1% of the gift (at least $0.25) plus $0.25 postage, which covers the network costs we pay for the recipient." };
export const revalidate = 300;

// Account sizes the gift program creates. Rent is read from Solana, not assumed.
const SIZES = { gift: 232, vault: 179, recipient: 179, chip: 128 } as const;

async function rents(): Promise<Record<keyof typeof SIZES, number> | null> {
  const hit = await cacheGet<Record<keyof typeof SIZES, number>>("rent", "v1", 24 * 3600_000);
  if (hit && Date.now() - hit.fetchedAt < 24 * 3600_000) return hit.data;
  try {
    const c = mainnetConn();
    const e = await Promise.all(Object.values(SIZES).map((s) => c.getMinimumBalanceForRentExemption(s)));
    const r = Object.fromEntries(Object.keys(SIZES).map((k, i) => [k, e[i] / 1e9])) as Record<keyof typeof SIZES, number>;
    await cacheSet("rent", "v1", r);
    return r;
  } catch {
    return hit?.data ?? null;
  }
}

export default async function PricingPage({ params }: { params: Promise<{ vc: string }> }) {
  const { fiat } = viewerFrom((await params).vc);
  const [sol, rent] = await Promise.all([cgSafe<{ solana?: Record<string, number> }>(`/simple/price?ids=solana&vs_currencies=usd,${fiat}`, 60), rents()]);
  const solUsd = sol.data?.solana?.usd ?? null;
  const solFiat = sol.data?.solana?.[fiat] ?? null;
  const rate = solUsd && solFiat ? solFiat / solUsd : null; // fiat per dollar, from the same response
  const inFiat = (usd: number | null) => (usd == null || rate == null ? "—" : formatFiat(usd * rate, fiat));
  const solToUsd = (s: number | null) => (s == null || solUsd == null ? null : s * solUsd);
  const fees = 4 * 5000 / 1e9; // two signatures to wrap, two to open, 5,000 lamports each
  const working = rent ? rent.gift + rent.vault : null;
  const spent = rent ? rent.recipient + fees : null;
  const gift = 40, fee = Math.max(0.25, gift * 0.01), postage = 0.25;

  return (
    <>
      <PageHero title="Pricing" lede="Free to send in practice mode. On mainnet you pay 1% of the gift (at least $0.25) plus $0.25 postage. Postage covers the network costs we pay, so the person you give to never needs a wallet balance, an app or a fee.">
        <div className="row"><CurrencyPicker value={fiat} /></div>
      </PageHero>

      <section className="k-sec">
        <div className="wide">
          <div className="k-prices">
            <article className="tile"><h3>One gift</h3><p>For birthdays, festivals, graduations and thank-yous, across borders.</p><div className="k-price">1%<small>+ $0.25 postage</small></div>
              <ul className="k-ticks"><li>Every basket: S&amp;P 500, single stocks, gold, Bitcoin, dollars, euros</li><li>Sealed until a date, up to 20 years</li><li>A printable folded card with a QR</li><li>The recipient&apos;s fees, paid by us</li></ul>
              <Link className="btn" href="/send">Send a gift</Link></article>
            <article className="tile hi"><h3>Wedding pot</h3><p>One link and one QR for the invitation. Guests pay 1% on each chip-in.</p><div className="k-price">$19<small>per pot</small></div>
              <ul className="k-ticks"><li>Guests chip in in their own currency</li><li>A public wall of notes</li><li>Organiser can close and refund</li><li>Up to $5,000 per pot after review</li></ul>
              <Link className="btn btn-quiet" href="/pot/new">Start a pot, free in practice mode</Link></article>
            <article className="tile"><h3>Teams</h3><p>For companies marking anniversaries and spot awards in many countries.</p><div className="k-price">Not built<small>an idea, not a product</small></div>
              <ul className="k-ticks"><li>Upload a list; each person sees their currency</li><li>No price is set</li></ul>
              <span className="small faint">Nothing to buy here yet</span></article>
          </div>
          <p className="small faint" style={{ marginTop: 18 }}>During the beta, Keepsake runs in practice mode on Solana devnet and charges nothing. These are the prices planned for mainnet.</p>
        </div>
      </section>

      <section className="k-sec alt">
        <div className="wide k-two top">
          <div>
            <SectionHead title="A worked example">A ${gift} birthday gift of the S&amp;P 500, shown in dollars and in {fiatName(fiat)}.</SectionHead>
            <p className="muted">On mainnet they would receive the full ${gift} of the S&amp;P 500, bought at the best live price across issuers, with a receipt that compares the price paid against a reference. In practice mode nothing is bought: a look-alike token is made, priced from the real one.</p>
            <Attr at={sol.fetchedAt} stale={sol.stale} />
          </div>
          <table className="data-table k-solid">
            <thead><tr><th>Line</th><th>Dollars</th><th>{fiatName(fiat)}</th></tr></thead>
            <tbody>
              <tr><td data-label="">The gift</td><td data-label="Dollars" className="tabular">${gift.toFixed(2)}</td><td data-label={fiatName(fiat)} className="tabular">{inFiat(gift)}</td></tr>
              <tr><td data-label="">Keepsake fee, 1%</td><td data-label="Dollars" className="tabular">${fee.toFixed(2)}</td><td data-label={fiatName(fiat)} className="tabular">{inFiat(fee)}</td></tr>
              <tr><td data-label="">Postage</td><td data-label="Dollars" className="tabular">${postage.toFixed(2)}</td><td data-label={fiatName(fiat)} className="tabular">{inFiat(postage)}</td></tr>
              <tr><td data-label=""><strong>You pay</strong></td><td data-label="Dollars" className="tabular"><strong>${(gift + fee + postage).toFixed(2)}</strong></td><td data-label={fiatName(fiat)} className="tabular"><strong>{inFiat(gift + fee + postage)}</strong></td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="k-sec">
        <div className="wide">
          <SectionHead title="What the network costs us, per gift">
            Solana charges a deposit (&ldquo;rent&rdquo;) for every account it stores, and a small fee per signature. We pay these so the recipient does not have to. Amounts are read live from Solana mainnet (practice gifts on devnet cost about half) and priced at today&apos;s SOL price{solUsd ? ` of $${solUsd.toFixed(2)}` : ""}.
          </SectionHead>
          <table className="data-table k-solid">
            <thead><tr><th>What</th><th>SOL</th><th>Dollars</th><th>Comes back?</th></tr></thead>
            <tbody>
              <tr><td data-label="">The gift&apos;s record ({SIZES.gift} bytes)</td><td data-label="SOL" className="tabular">{rent ? rent.gift.toFixed(5) : "—"}</td><td data-label="Dollars" className="tabular">{fmt(solToUsd(rent?.gift ?? null))}</td><td data-label="Comes back?">Yes, when it&apos;s opened or cancelled</td></tr>
              <tr><td data-label="">The vault that holds the tokens</td><td data-label="SOL" className="tabular">{rent ? rent.vault.toFixed(5) : "—"}</td><td data-label="Dollars" className="tabular">{fmt(solToUsd(rent?.vault ?? null))}</td><td data-label="Comes back?">Yes, when it&apos;s opened or cancelled</td></tr>
              <tr><td data-label="">The recipient&apos;s token account</td><td data-label="SOL" className="tabular">{rent ? rent.recipient.toFixed(5) : "—"}</td><td data-label="Dollars" className="tabular">{fmt(solToUsd(rent?.recipient ?? null))}</td><td data-label="Comes back?">No, they keep it</td></tr>
              <tr><td data-label="">Signatures to wrap and open (4)</td><td data-label="SOL" className="tabular">{fees.toFixed(5)}</td><td data-label="Dollars" className="tabular">{fmt(solToUsd(fees))}</td><td data-label="Comes back?">No</td></tr>
              <tr><td data-label="">A guest&apos;s chip-in record ({SIZES.chip} bytes)</td><td data-label="SOL" className="tabular">{rent ? rent.chip.toFixed(5) : "—"}</td><td data-label="Dollars" className="tabular">{fmt(solToUsd(rent?.chip ?? null))}</td><td data-label="Comes back?">Yes, when the pot is opened</td></tr>
            </tbody>
          </table>
          <p className="muted" style={{ marginTop: 16 }}>
            So each single gift ties up about {working != null ? `${working.toFixed(4)} SOL (${fmt(solToUsd(working))})` : "—"} until it&apos;s opened, and spends about{" "}
            {spent != null ? `${spent.toFixed(4)} SOL (${fmt(solToUsd(spent))})` : "—"} for good. Postage of $0.25 covers that.
          </p>
          <Fold summary="How these amounts are worked out"><p>Account sizes are those the gift program creates; the vault and recipient sizes are for a Token-2022 stock token with its extensions. Signature fees exclude priority fees, which we only add when the network is busy.</p></Fold>
          <Attr at={sol.fetchedAt} stale={sol.stale} />
        </div>
      </section>

      <section className="k-sec alt">
        <div className="wide">
          <SectionHead title="Questions about money" center />
          <div className="k-faq">
            <details><summary>Does the person I give to pay anything?</summary><p>No. Opening a gift is free for them, and we pay the network fees. If they later sell for dollars or move the tokens, the exchange or wallet they use may charge its own fee.</p></details>
            <details><summary>Can I get my money back?</summary><p>Until the person accepts the gift, you can cancel it from My gifts and the tokens come back to your wallet. The fee and postage are not refunded, because the network costs were already paid.</p></details>
            <details><summary>Why not a flat fee?</summary><p>A flat fee would make small gifts expensive. With 1% at a $0.25 minimum, a $10 gift costs $10.50 and a $100 gift costs $101.25.</p></details>
            <details><summary>Is there a spread hidden in the price?</summary><p>Not in the plan. On mainnet the token will be bought through a public exchange route at the live price, and the receipt will compare that price with the median of other prices. Practice mode buys nothing, so there is nothing to skim.</p></details>
            <details><summary>What does practice mode cost?</summary><p>Nothing. Practice gifts use test tokens on Solana devnet, priced off the real ones, and we pay the test-network fees.</p></details>
          </div>
        </div>
      </section>
    </>
  );
}

function fmt(v: number | null) {
  return v == null ? "—" : `$${v.toFixed(v < 0.01 ? 4 : 3)}`;
}
