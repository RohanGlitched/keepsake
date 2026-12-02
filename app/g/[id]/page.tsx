import type { Metadata } from "next";
import Link from "next/link";
import { giftView, sampleGift } from "@/lib/gifts";
import { viewer } from "@/lib/views";
import { store } from "@/lib/store";
import { guard } from "@/lib/guard";
import { candidateByCgId } from "@/lib/catalogue";
import { explorer } from "@/lib/solana/relayer";
import { programId } from "@/lib/solana/program";
import GiftClient from "./GiftClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return {
    title: id === "sample" ? "A sample gift" : "A gift for you",
    description: "Someone sent you a slice of something real. Open it in your own currency; no crypto knowledge needed.",
    robots: { index: false },
  };
}

export default async function GiftPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ cur?: string }> }) {
  const { id } = await params;
  const { cur } = await searchParams;
  const { fiat, country } = await viewer(cur);
  const view = id === "sample" ? await sampleGift(fiat) : await giftView(id, fiat).catch(() => null);
  if (!view) {
    return (
      <section className="section">
        <div className="col stack">
          <h1>We can&apos;t find this gift</h1>
          <p className="lede">The link may be cut short, or the gift was made on another Keepsake server. Check you copied the whole link from your message or card.</p>
          <div className="row">
            <Link className="btn btn-primary" href="/g/sample">Open a sample gift</Link>
            <Link className="btn btn-quiet" href="/">Go to Keepsake</Link>
          </div>
        </div>
      </section>
    );
  }
  const real = candidateByCgId(view.meta.mirrors);
  const [verdict, receipt] = await Promise.all([
    real ? guard(real.mint).catch(() => null) : Promise.resolve(null),
    view.meta.receiptHash ? store.getReceipt(view.meta.receiptHash) : Promise.resolve(null),
  ]);
  return (
    <GiftClient
      view={view}
      viewerCountry={country}
      realToken={real ? { symbol: real.symbol, name: real.name, issuer: real.issuer, mint: real.mint } : null}
      verdict={verdict ? { verdict: verdict.verdict, headline: verdict.headline, detail: verdict.detail } : null}
      receiptLine={receipt?.line ?? null}
      links={{
        vault: view.sample ? null : explorer("address", view.address),
        create: view.meta.createSig ? explorer("tx", view.meta.createSig) : null,
        open: view.meta.openSig ? explorer("tx", view.meta.openSig) : null,
        program: explorer("address", programId().toBase58()),
      }}
    />
  );
}
