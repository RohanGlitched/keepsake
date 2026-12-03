import type { Metadata } from "next";
import Link from "next/link";
import { giftView, sampleGift } from "@/lib/gifts";
import { viewerFrom } from "@/lib/views";
import { fiatName } from "@/lib/fiat";
import CardClient from "./CardClient";

export const metadata: Metadata = { title: "Print the card", robots: { index: false } };
export const revalidate = 15;

export default async function CardPage({ params }: { params: Promise<{ id: string; vc: string }> }) {
  const { id, vc } = await params;
  const { fiat, auto } = viewerFrom(vc);
  const v = id === "sample" ? await sampleGift(fiat) : await giftView(id, fiat, auto).catch(() => null);
  if (!v) {
    return (
      <section className="section">
        <div className="col stack">
          <h1>We can&apos;t find this gift</h1>
          <p className="lede">Print the card from the page you saw after wrapping the gift, or from My gifts in the browser you used.</p>
          <div className="row"><Link className="btn btn-primary" href="/me">My gifts</Link></div>
        </div>
      </section>
    );
  }
  const front = v.ribbon.values.slice(0, Math.max(2, v.ribbon.bowAt + 1));
  const sealIso = v.account && v.account.unlockTs * 1000 > Date.now() ? new Date(v.account.unlockTs * 1000).toISOString() : null;
  return (
    <CardClient
      id={id}
      sample={v.sample}
      protectedGift={v.meta.protected}
      sealedNote={v.meta.note}
      front={front}
      family={v.basket.family}
      basketPlain={v.basket.short}
      ribbonLabel={`The front of the card: a ribbon drawn from ${v.basket.short}'s price over the six months before the gift, in ${fiatName(fiat)}.`}
      sealIso={sealIso}
      occasion={v.meta.occasion}
    />
  );
}

export function generateStaticParams() {
  return [];
}
