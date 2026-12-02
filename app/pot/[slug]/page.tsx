import type { Metadata } from "next";
import Link from "next/link";
import { store } from "@/lib/store";
import { viewer, tokenizedContext } from "@/lib/views";
import { basketById, PRACTICE } from "@/lib/catalogue";
import { getPriceBook, priceIn } from "@/lib/market";
import { readGift, vaultBalance, explorer } from "@/lib/solana/relayer";
import { rawToUi, OUNCE_GRAMS } from "@/lib/amount";
import { formatFiat, fiatName } from "@/lib/fiat";
import { chartFor } from "@/lib/views";
import GiftBox from "@/components/GiftBox";
import Attr from "@/components/Attr";
import CurrencyPicker from "@/components/CurrencyPicker";
import PotClient from "./PotClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const pot = await store.getPot((await params).slug);
  return { title: pot ? `${pot.names}'s pot` : "Pot not found", description: "Chip in to a first portfolio. Every guest sees the total in their own currency." };
}

export default async function PotPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ cur?: string }> }) {
  const { slug } = await params;
  const { fiat, country } = await viewer((await searchParams).cur);
  const pot = await store.getPot(slug);
  if (!pot) {
    return (
      <section className="section"><div className="col stack">
        <h1>We can&apos;t find this pot</h1>
        <p className="lede">Check the link on the invitation, or start your own.</p>
        <div className="row"><Link className="btn btn-primary" href="/pot/new">Start a group pot</Link></div>
      </div></section>
    );
  }
  const b = basketById(pot.basket)!;
  const p = PRACTICE[pot.basket];
  const [g, vault, book, chart, ctx] = await Promise.all([readGift(pot.gift), vaultBalance(pot.gift, p.mint, p.program), getPriceBook(), chartFor(p.mirrors, fiat), tokenizedContext(pot.basket)]);
  const ui = vault ? rawToUi(vault, p.decimals, p.multiplier) : 0;
  const px = priceIn(book, p.mirrors, fiat);
  const total = px != null ? ui * px : null;
  const goalLocal = pot.goalUsd && px ? pot.goalUsd * (px / (priceIn(book, p.mirrors, "usd") || px)) : null;
  const dateLabel = pot.dateIso ? new Date(pot.dateIso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : null;
  const what = b.family === "gold" ? `${(ui * OUNCE_GRAMS).toFixed(2)} g of gold` : `${b.short}`;

  return (
    <>
      <section className="table-band gift-stage">
        <div className="col">
          <div className="pot-cover">
            <span className="faint">{pot.occasion === "wedding" ? "Wedding pot" : "Group pot"}{dateLabel ? `, ${dateLabel}` : ""}</span>
            <h1>{pot.names}</h1>
          </div>
          <div className="gift-object"><GiftBox values={chart.pts.map((q) => q[1])} family={b.family} sealed={Boolean(g?.account && g.account.unlockTs * 1000 > Date.now())} label={`The pot's box. Its ribbon is ${b.short} over the last year in ${fiatName(fiat)}.`} /></div>
          <div className="pot-cover">
            <span className="pot-total">{formatFiat(total, fiat)}</span>
            <span className="muted">{b.family === "gold" ? what : `of ${b.short}`} so far, from {pot.chips.length} {pot.chips.length === 1 ? "guest" : "guests"}</span>
            {goalLocal && total != null && (
              <div className="goal-bar" role="img" aria-label={`${Math.round((total / goalLocal) * 100)}% of the goal`}><span style={{ width: `${Math.min(100, (total / goalLocal) * 100)}%` }} /></div>
            )}
            {goalLocal && <span className="small faint">Goal {formatFiat(goalLocal, fiat)}</span>}
            <CurrencyPicker value={fiat} />
          </div>
          <PotClient slug={slug} gift={pot.gift} organiser={pot.organiser} fiat={fiat} country={country} open={Boolean(g?.account)} closed={Boolean(g?.account?.potClosed)} basketShort={b.short} initialWall={pot.chips.slice().reverse().map((c) => ({ name: c.name, note: c.note, usd: c.usd, ts: c.ts, proof: explorer("tx", c.sig), value: px != null ? rawToUi(c.amountRaw, p.decimals, p.multiplier) * px : null }))} />
          <Attr at={book.fetchedAt} />
        </div>
      </section>

      <section className="section">
        <div className="col stack">
          <h2>What&apos;s inside</h2>
          <p>{b.what}</p>
          {ctx && <p className="muted">This pot holds part of {formatFiat(ctx.cap, "usd", { compact: true })} of tokenized {ctx.name.toLowerCase()} on all chains. <span className="attr"><a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a></span></p>}
          <dl className="kv">
            <dt>The vault</dt><dd><a href={explorer("address", pot.gift)} target="_blank" rel="noreferrer">{pot.gift}</a></dd>
            <dt>Held as</dt><dd>Practice {p.symbol} on Solana devnet, priced off the real token</dd>
          </dl>
        </div>
      </section>
      <section className="section">
        <div className="col stack">
          <h2>How the couple opens it</h2>
          <p className="muted">The organiser holds a private claim link. On the day, the couple opens the pot with it exactly like a single gift: sign in, untie the ribbon, and everything in the vault lands in their wallet in one step. Keepsake pays the fee.</p>
          <div className="faq">
            <details><summary>Can I chip in from another country?</summary><p className="muted">Yes. You pay in dollars underneath; this page shows every amount in your own currency.</p></details>
            <details><summary>Who sees my note?</summary><p className="muted">Everyone who visits this page. Notes on a pot wall are public, like a guest book.</p></details>
            <details><summary>What if the wedding is called off?</summary><p className="muted">The gift program can cancel a pot and pay every guest back their share of what&apos;s in the vault. The button for organisers arrives in the next release.</p></details>
          </div>
        </div>
      </section>
    </>
  );
}
