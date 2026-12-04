import type { Metadata } from "next";
import Link from "next/link";
import { store } from "@/lib/store";
import { viewerFrom, tokenizedContext, chartFor } from "@/lib/views";
import { basketById, PRACTICE } from "@/lib/catalogue";
import { getPriceBook, priceIn } from "@/lib/market";
import { readGift, vaultBalance, explorer } from "@/lib/solana/relayer";
import { rawToUi, OUNCE_GRAMS } from "@/lib/amount";
import { formatFiat } from "@/lib/fiat";
import { passAsset } from "@/components/flows/copy";
import Attr from "@/components/Attr";
import CurrencyChips from "@/components/flows/CurrencyChips";
import { notFound } from "next/navigation";
import { potWithChain } from "@/lib/closed";
import PotClient from "./PotClient";
import "@/components/flows/flows.css";

export const revalidate = 15;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const pot = await store.getPot((await params).slug);
  const og = `/api/og?kind=pot&name=${encodeURIComponent(pot?.names ?? "")}`;
  return { openGraph: { images: [{ url: og, width: 1200, height: 630, alt: "A Keepsake group pot" }] }, twitter: { card: "summary_large_image", images: [og] }, title: pot ? `${pot.names}'s pot` : "Pot not found", description: "Chip in to a first portfolio. Every guest sees the total in their own currency, and nobody needs to know anything about crypto." };
}

export default async function PotPage({ params }: { params: Promise<{ slug: string; vc: string }> }) {
  const { slug, vc } = await params;
  const { fiat, country } = viewerFrom(vc);
  const stored = await store.getPot(slug);
  if (!stored) notFound();
  const pot = await potWithChain(stored);
  const b = basketById(pot.basket)!;
  const p = PRACTICE[pot.basket];
  const [g, vault, book, chart, ctx] = await Promise.all([readGift(pot.gift), vaultBalance(pot.gift, p.mint, p.program), getPriceBook(), chartFor(p.mirrors, fiat), tokenizedContext(pot.basket)]);
  const ui = vault ? rawToUi(vault, p.decimals, p.multiplier) : 0;
  const px = priceIn(book, p.mirrors, fiat);
  const total = px != null ? ui * px : null;
  const goalLocal = pot.goalUsd && px ? pot.goalUsd * (px / (priceIn(book, p.mirrors, "usd") || px)) : null;
  const dateLabel = pot.dateIso ? new Date(pot.dateIso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : null;
  const usdc = priceIn(book, "usd-coin", fiat);
  const usdcUsd = priceIn(book, "usd-coin", "usd");
  const rate = usdc && usdcUsd ? usdc / usdcUsd : null;
  const guests = pot.chips.length;
  const locked = Boolean(g?.account && g.account.unlockTs * 1000 > Date.now());
  const issuer = b.candidates?.[0]?.issuer ?? null;
  const pts = chart.pts.map((q) => q[1]);

  return (
    <section className="fl-page">
      <div className="col">
        <div className="fl-narrow" style={{ maxWidth: 600 }}>
          <div className="fl-head">
            <span className="fl-faint">{pot.occasion === "wedding" ? "Wedding pot" : "Group pot"}{dateLabel ? `, ${dateLabel}` : ""}</span>
            <h1>{pot.names}</h1>
          </div>
          <CurrencyChips value={fiat} />
          <PotClient
            head={{ asset: passAsset(pot.basket), values: pts.length > 1 ? pts : [1, 1], times: chart.pts.map((q) => q[0]), name: b.family === "gold" ? "Gold pot" : `${b.short} pot`, forLine: pot.names, pill: locked ? "Locked" : g?.account ? "Collecting" : "Opened", total, guests, ui, goalLocal, gold: b.family === "gold", basketShort: b.short, gramsPerUnit: OUNCE_GRAMS }}
            teamMade={Boolean(pot.demo)} slug={slug} gift={pot.gift} organiser={pot.organiser} fiat={fiat} country={country} open={Boolean(g?.account)} closed={Boolean(g?.account?.potClosed)} basketShort={b.short} rate={rate} issuer={issuer} initialWall={pot.chips.slice().reverse().map((c) => ({ name: c.name, note: c.note, usd: c.usd, ts: c.ts, proof: explorer("tx", c.sig), team: Boolean(c.practice && pot.demo), value: px != null ? rawToUi(c.amountRaw, p.decimals, p.multiplier) * px : null }))} />
          <Attr at={book.fetchedAt} />

          <div className="fl-card">
            <h2 style={{ fontSize: 22 }}>What&apos;s inside</h2>
            <p>{b.what}</p>
            {ctx && <p className="muted">This pot holds part of {formatFiat(ctx.cap, "usd", { compact: true })} of tokenized {ctx.name.toLowerCase()} on all chains. <span className="attr"><a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a></span></p>}
            <details className="details-fold">
              <summary>Details for the curious</summary>
              <dl className="fl-kv wide" style={{ paddingTop: 8 }}>
                <dt>The safe box</dt><dd><a href={explorer("address", pot.gift)} target="_blank" rel="noreferrer">{pot.gift}</a></dd>
                <dt>Held as</dt><dd>Practice {p.symbol} on Solana&apos;s test network, priced off the real token</dd>
              </dl>
            </details>
          </div>

          <div className="fl-card">
            <h2 style={{ fontSize: 22 }}>How the couple opens it</h2>
            <p className="muted">The organiser holds a private link. On the day, the couple opens the pot with it exactly like a single gift: open the pass (signing in with Google or email, or skipping that), and everything lands in their wallet in one step. Keepsake pays the fee.</p>
            <div className="faq">
              <details><summary>Can I chip in from another country?</summary><p className="muted">Yes. This page shows every amount in your own currency.</p></details>
              <details><summary>Do I need a crypto wallet?</summary><p className="muted">Not in the practice version: pick an amount and tap Chip in. The real version takes dollars (USDC) from a Solana wallet. Paying by card or bank is planned, not built yet.</p></details>
              <details><summary>Who sees my note?</summary><p className="muted">Everyone who visits this page. Notes on a pot wall are public, like a guest book.</p></details>
              <details><summary>What if the wedding is called off?</summary><p className="muted">The organiser can cancel the pot and every guest is paid back their own share of what is in it.</p></details>
            </div>
            <p className="small"><Link href="/safety">Read the safety notes</Link></p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function generateStaticParams() {
  return [];
}
