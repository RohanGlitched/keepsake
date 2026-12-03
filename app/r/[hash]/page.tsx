import type { Metadata } from "next";
import Link from "next/link";
import { store } from "@/lib/store";
import { receiptHash } from "@/lib/choose";
import { basketById } from "@/lib/catalogue";
import { countryName } from "@/lib/fiat";
import { readGift, explorer } from "@/lib/solana/relayer";
import Attr from "@/components/Attr";

export const metadata: Metadata = { title: "Why this token", description: "The full record of how Keepsake picked the token inside a gift." };
export const revalidate = 600;

const usd = (v: number | null) => (v == null ? "—" : v >= 1000 ? `$${v.toLocaleString("en", { maximumFractionDigits: 2 })}` : `$${v.toFixed(v < 1 ? 4 : 2)}`);
const big = (v: number | null) => (v == null ? "—" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v)}`);
const yn = (v: boolean | null) => (v == null ? "Not checked" : v ? "Yes" : "No");

export default async function ReceiptPage({ params }: { params: Promise<{ hash: string }> }) {
  const { hash } = await params;
  const clean = /^[0-9a-f]{64}$/.test(hash) ? hash : "";
  const r = clean ? await store.getReceipt(clean) : null;
  if (!r) {
    return (
      <section className="section">
        <div className="col stack">
          <h1>We can&apos;t find this receipt</h1>
          <p className="lede">Receipts are kept for every gift and every live pick on the home page. Check you copied the whole link, which ends in a 64-character code.</p>
          <div className="row"><Link className="btn btn-primary" href="/">See today&apos;s picks</Link><Link className="btn btn-quiet" href="/docs#method">How the choice works</Link></div>
        </div>
      </section>
    );
  }
  const b = basketById(r.basket);
  const recomputed = receiptHash(r);
  const gifts = (await store.listGifts({ limit: 200 })).filter((g) => g.receiptHash === clean);
  const onChain = await Promise.all(gifts.slice(0, 3).map(async (g) => ({ g, acc: await readGift(g.address).catch(() => null) })));
  const at = Date.parse(r.at);

  return (
    <>
      <section className="table-band" style={{ padding: "40px 0 32px" }}>
        <div className="col stack">
          <span className="faint">Receipt for {b?.plain ?? r.basket}, {usd(r.amountUsd)} for someone in {countryName(r.country)}</span>
          <h1>Why this token</h1>
          <p className="lede">{r.line}</p>
          <p className="small faint">Worked out {new Date(at).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" })} UTC from live market data.</p>
        </div>
      </section>

      <section className="section">
        <div className="col stack">
          <h2>The rule</h2>
          <p>{r.rule}</p>
          <h2 style={{ marginTop: 24 }}>The reference price</h2>
          <p className="muted">So that no single issuer sets the price, the reference is the median of {r.refSources.length} prices: {usd(r.refUsd)}.</p>
          <table className="data-table">
            <thead><tr><th>Source</th><th>Kind</th><th>Price</th></tr></thead>
            <tbody>
              {r.refSources.map((s) => (
                <tr key={s.label}><td data-label="">{s.label}</td><td data-label="Kind">{s.kind === "issuer" ? "Issuer token" : "Exchange"}</td><td data-label="Price" className="tabular">{usd(s.usd)}</td></tr>
              ))}
            </tbody>
          </table>
          <Attr at={at} />
        </div>
      </section>

      <section className="section">
        <div className="wide stack">
          <div className="col" style={{ padding: 0, margin: 0 }}><h2>Every candidate</h2></div>
          <p className="muted">Each issuer&apos;s token for this asset, with what it would have cost to buy {usd(r.amountUsd)} of it at that moment.</p>
          <table className="data-table">
            <thead>
              <tr><th>Token</th><th>Paid per token</th><th>Versus reference</th><th>Solana pools</th><th>Holders</th><th>Listing matches</th><th>Verified</th><th>Route</th><th>Result</th></tr>
            </thead>
            <tbody>
              {r.rows.map((x) => (
                <tr key={x.mint}>
                  <td data-label=""><strong style={{ color: x.symbol === r.chosen ? "var(--ribbon)" : undefined }}>{x.symbol}</strong> <span className="faint small">{x.issuer}</span></td>
                  <td data-label="Paid per token" className="tabular">{usd(x.fillUsd)}</td>
                  <td data-label="Versus reference" className="tabular">{x.costVsRefPct == null ? "—" : `${x.costVsRefPct > 0 ? "+" : ""}${x.costVsRefPct.toFixed(2)}%`}</td>
                  <td data-label="Solana pools" className="tabular">{big(x.poolsUsd)}</td>
                  <td data-label="Holders" className="tabular">{x.holders?.toLocaleString("en") ?? "—"}</td>
                  <td data-label="Listing matches">{yn(x.identity.cgMintMatch)}</td>
                  <td data-label="Verified">{yn(x.identity.gtVerified)}</td>
                  <td data-label="Route" className="small">{x.route ? `${x.route}${x.hops ? `, ${x.hops} hop${x.hops > 1 ? "s" : ""}` : ""}` : "—"}</td>
                  <td data-label="Result">{x.symbol === r.chosen ? <strong>Chosen</strong> : x.excluded ?? "Passed, not cheapest"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Attr at={at} gt />
        </div>
      </section>

      <section className="section">
        <div className="col stack">
          <h2>Check it yourself</h2>
          <p className="muted">This receipt is hashed with SHA-256. When a gift is wrapped, the hash is written into the gift&apos;s account on Solana, so the reasoning can&apos;t be changed afterwards.</p>
          <dl className="kv">
            <dt>Receipt hash</dt><dd><code style={{ fontSize: 13 }}>{clean}</code></dd>
            <dt>Recomputed now</dt><dd>{recomputed === clean ? <span className="badge ok">Matches</span> : <span className="badge bad">Doesn&apos;t match</span>}</dd>
            {onChain.length === 0 && <><dt>On chain</dt><dd className="muted">No gift uses this receipt yet. It was a live pick shown on the site.</dd></>}
            {onChain.map(({ g, acc }) => (
              <div key={g.address} style={{ display: "contents" }}>
                <dt>Gift</dt><dd><a href={explorer("address", g.address)} target="_blank" rel="noreferrer">{g.address}</a></dd>
                <dt>Hash stored in it</dt>
                <dd>{acc?.account ? (acc.account.receiptHash === clean ? <span className="badge ok">Matches this receipt</span> : <span className="badge bad">Different hash</span>) : <span className="muted">The gift has been opened and its account closed. See the <a href={explorer("tx", g.createSig)} target="_blank" rel="noreferrer">wrapping transaction</a>.</span>}</dd>
              </div>
            ))}
          </dl>
          <h3>Where the numbers came from</h3>
          <ul className="muted" style={{ overflowWrap: "anywhere" }}>{r.endpoints.map((e) => <li key={e}>{e}</li>)}</ul>
          <p className="small faint">In practice mode the gift holds a devnet practice token, but the choice above was made with real mainnet prices, pools and quotes.</p>
          <div className="row"><Link className="btn btn-primary" href="/send">Send a gift</Link><Link className="btn btn-quiet" href="/docs#method">How the choice works</Link></div>
        </div>
      </section>
    </>
  );
}

export function generateStaticParams() {
  return [];
}
