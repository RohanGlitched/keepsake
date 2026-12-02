import type { Metadata } from "next";
import Link from "next/link";
import { viewer } from "@/lib/views";
import { cgSafe } from "@/lib/cg";
import { cacheGet, cacheSet } from "@/lib/cache";
import { mainnetConn } from "@/lib/rpc";
import { formatFiat, fiatName } from "@/lib/fiat";
import Attr from "@/components/Attr";
import CurrencyPicker from "@/components/CurrencyPicker";

export const metadata: Metadata = { title: "Pricing", description: "Free to send. 1% of the gift (at least $0.25) plus $0.25 postage, which covers the network costs we pay for the recipient." };
export const dynamic = "force-dynamic";

// Account sizes the gift program creates. Rent is read from Solana, not assumed.
const SIZES = { gift: 232, vault: 179, recipient: 179, chip: 128 } as const;

async function rents(): Promise<Record<keyof typeof SIZES, number> | null> {
  const hit = cacheGet<Record<keyof typeof SIZES, number>>("rent", "v1");
  if (hit && Date.now() - hit.fetchedAt < 24 * 3600_000) return hit.data;
  try {
    const c = mainnetConn();
    const e = await Promise.all(Object.values(SIZES).map((s) => c.getMinimumBalanceForRentExemption(s)));
    const r = Object.fromEntries(Object.keys(SIZES).map((k, i) => [k, e[i] / 1e9])) as Record<keyof typeof SIZES, number>;
    cacheSet("rent", "v1", r);
    return r;
  } catch {
    return hit?.data ?? null;
  }
}

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ cur?: string }> }) {
  const { fiat } = await viewer((await searchParams).cur);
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
      <section className="table-band" style={{ padding: "40px 0 32px" }}>
        <div className="col stack">
          <h1>Pricing</h1>
          <p className="lede">Free to send. You pay 1% of the gift (at least $0.25) plus $0.25 postage. Postage covers the network costs we pay so the person you give to never needs a wallet balance, an app or a fee.</p>
          <div className="row"><CurrencyPicker value={fiat} /></div>
        </div>
      </section>

      <section className="section">
        <div className="wide">
          <div className="price-row">
            <div className="slip">
              <h2 style={{ fontSize: 26 }}>Personal</h2>
              <p className="pot-total" style={{ fontSize: 30 }}>1% + $0.25</p>
              <p className="muted">For birthdays, festivals, graduations and thank-yous, across borders.</p>
              <ul className="muted small" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
                <li>Every basket: S&P 500, single stocks, gold, Bitcoin, dollars, euros</li>
                <li>Sealing until a date, up to 20 years</li>
                <li>A printable folded card with a QR</li>
                <li>The recipient&apos;s fees, paid by us</li>
              </ul>
              <Link className="btn btn-primary btn-sm" href="/send" style={{ marginTop: 8 }}>Send a gift</Link>
            </div>
            <div className="slip">
              <h2 style={{ fontSize: 26 }}>Registry</h2>
              <p className="pot-total" style={{ fontSize: 30 }}>$19 per pot</p>
              <p className="muted">For weddings and new babies: one link and one QR for the invitation. Guests pay 1% on each chip-in.</p>
              <ul className="muted small" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
                <li>A custom pot address and cover</li>
                <li>Thank-you list export</li>
                <li>Six card designs, no Keepsake mark on the back</li>
                <li>Up to $5,000 per pot after review</li>
              </ul>
              <Link className="btn btn-quiet btn-sm" href="/pot/new" style={{ marginTop: 8 }}>Start a pot (free in practice mode)</Link>
            </div>
            <div className="slip">
              <h2 style={{ fontSize: 26 }}>Teams</h2>
              <p className="pot-total" style={{ fontSize: 30 }}>$79 a month</p>
              <p className="muted">For remote companies marking anniversaries and spot awards for people in many countries.</p>
              <ul className="muted small" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
                <li>30 gifts included, then $2 each, plus 0.5%</li>
                <li>Upload a list; each person gets the gift in their currency</li>
                <li>Country rules handled for you</li>
                <li>Branded cards, invoices and an API</li>
              </ul>
              <span className="small faint" style={{ marginTop: 8 }}>Coming after the beta</span>
            </div>
          </div>
          <p className="small faint" style={{ marginTop: 18 }}>During the beta, Keepsake runs in practice mode on Solana devnet and charges nothing. These are the prices we plan to charge on mainnet.</p>
        </div>
      </section>

      <section className="section">
        <div className="col stack">
          <h2>A worked example</h2>
          <p className="muted">A ${gift} birthday gift of the S&P 500.</p>
          <table className="data-table">
            <tbody>
              <tr><td data-label="">The gift</td><td data-label="Dollars" className="tabular">${gift.toFixed(2)}</td><td data-label={fiatName(fiat)} className="tabular">{inFiat(gift)}</td></tr>
              <tr><td data-label="">Keepsake fee, 1%</td><td data-label="Dollars" className="tabular">${fee.toFixed(2)}</td><td data-label={fiatName(fiat)} className="tabular">{inFiat(fee)}</td></tr>
              <tr><td data-label="">Postage</td><td data-label="Dollars" className="tabular">${postage.toFixed(2)}</td><td data-label={fiatName(fiat)} className="tabular">{inFiat(postage)}</td></tr>
              <tr><td data-label=""><strong>You pay</strong></td><td data-label="Dollars" className="tabular"><strong>${(gift + fee + postage).toFixed(2)}</strong></td><td data-label={fiatName(fiat)} className="tabular"><strong>{inFiat(gift + fee + postage)}</strong></td></tr>
            </tbody>
          </table>
          <p className="muted">They receive the full ${gift} of the S&P 500, bought at the best live price across issuers. The receipt shows the price paid against an independent reference, so you can see nothing was skimmed.</p>
          <Attr at={sol.fetchedAt} stale={sol.stale} />
        </div>
      </section>

      <section className="section">
        <div className="col stack">
          <h2>What the network costs us, per gift</h2>
          <p className="muted">Solana charges a deposit (&ldquo;rent&rdquo;) for every account it stores, and a small fee per signature. We pay these so the recipient doesn&apos;t have to. Amounts below are read live from Solana and priced at today&apos;s SOL price{solUsd ? ` of $${solUsd.toFixed(2)}` : ""}.</p>
          <table className="data-table">
            <thead><tr><th>What</th><th>SOL</th><th>Dollars</th><th>Comes back?</th></tr></thead>
            <tbody>
              <tr><td data-label="">The gift&apos;s record ({SIZES.gift} bytes)</td><td data-label="SOL" className="tabular">{rent ? rent.gift.toFixed(5) : "—"}</td><td data-label="Dollars" className="tabular">{fmt(solToUsd(rent?.gift ?? null))}</td><td data-label="Comes back?">Yes, when it&apos;s opened or cancelled</td></tr>
              <tr><td data-label="">The vault that holds the tokens</td><td data-label="SOL" className="tabular">{rent ? rent.vault.toFixed(5) : "—"}</td><td data-label="Dollars" className="tabular">{fmt(solToUsd(rent?.vault ?? null))}</td><td data-label="Comes back?">Yes, when it&apos;s opened or cancelled</td></tr>
              <tr><td data-label="">The recipient&apos;s token account</td><td data-label="SOL" className="tabular">{rent ? rent.recipient.toFixed(5) : "—"}</td><td data-label="Dollars" className="tabular">{fmt(solToUsd(rent?.recipient ?? null))}</td><td data-label="Comes back?">No, they keep it</td></tr>
              <tr><td data-label="">Signatures to wrap and open (4)</td><td data-label="SOL" className="tabular">{fees.toFixed(5)}</td><td data-label="Dollars" className="tabular">{fmt(solToUsd(fees))}</td><td data-label="Comes back?">No</td></tr>
              <tr><td data-label="">A guest&apos;s chip-in record ({SIZES.chip} bytes)</td><td data-label="SOL" className="tabular">{rent ? rent.chip.toFixed(5) : "—"}</td><td data-label="Dollars" className="tabular">{fmt(solToUsd(rent?.chip ?? null))}</td><td data-label="Comes back?">Yes, when the pot is opened</td></tr>
            </tbody>
          </table>
          <p className="muted">
            So each single gift ties up about {working != null ? `${working.toFixed(4)} SOL (${fmt(solToUsd(working))})` : "—"} until it&apos;s opened, and spends about{" "}
            {spent != null ? `${spent.toFixed(4)} SOL (${fmt(solToUsd(spent))})` : "—"} for good. Postage of $0.25 covers that.
          </p>
          <p className="small faint">Account sizes are those the gift program creates; the vault and recipient sizes are for a Token-2022 stock token with its extensions. Signature fees exclude priority fees, which we only add when the network is busy.</p>
          <Attr at={sol.fetchedAt} stale={sol.stale} />
        </div>
      </section>

      <section className="section">
        <div className="col stack">
          <h2>Questions about money</h2>
          <div className="faq">
            <details><summary>Does the person I give to pay anything?</summary><p className="muted">No. Opening a gift is free for them, and we pay the network fees. If they later sell for dollars or move the tokens, the exchange or wallet they use may charge its own fee.</p></details>
            <details><summary>Can I get my money back?</summary><p className="muted">Until the gift is opened or accepted, you can cancel it from My gifts and the tokens come back to your wallet. The fee and postage aren&apos;t refunded, because the network costs were already paid.</p></details>
            <details><summary>Why not a flat fee?</summary><p className="muted">A flat fee would make small gifts expensive. With 1% at a $0.25 minimum, a $10 gift costs $10.50 and a $100 gift costs $101.25.</p></details>
            <details><summary>Is there a spread hidden in the price?</summary><p className="muted">No. The token is bought through a public exchange route at the live price, and the receipt for every gift compares that price with the median of several independent prices.</p></details>
            <details><summary>What does practice mode cost?</summary><p className="muted">Nothing. Practice gifts use test tokens on Solana devnet, priced off the real ones, and we pay the test-network fees.</p></details>
          </div>
        </div>
      </section>
    </>
  );
}

function fmt(v: number | null) {
  return v == null ? "—" : `$${v.toFixed(v < 0.01 ? 4 : 3)}`;
}
