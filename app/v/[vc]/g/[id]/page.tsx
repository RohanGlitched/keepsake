import type { Metadata } from "next";
import { giftView, sampleGift } from "@/lib/gifts";
import { viewerFrom } from "@/lib/views";
import { store } from "@/lib/store";
import { guard } from "@/lib/guard";
import { candidateByCgId } from "@/lib/catalogue";
import { explorer } from "@/lib/solana/relayer";
import { getPriceBook, priceIn } from "@/lib/market";
import { programId } from "@/lib/solana/program";
import GiftClient from "./GiftClient";
import ResendHelp from "@/components/flows/ResendHelp";

export const revalidate = 15;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return {
    title: id === "sample" ? "A sample gift" : "A gift for you",
    description: "Someone sent you a slice of something real. Open it in your own currency; no crypto knowledge needed.",
    robots: { index: false },
  };
}

export default async function GiftPage({ params }: { params: Promise<{ id: string; vc: string }> }) {
  const { id, vc } = await params;
  const { fiat, country } = viewerFrom(vc);
  const view = id === "sample" ? await sampleGift(fiat) : await giftView(id, fiat).catch(() => null);
  if (!view) return <ResendHelp title="We could not find this gift" reason="Nothing is lost. The link you opened is cut short, mistyped, or from a different Keepsake. Long links often get trimmed by chat apps." />;
  const real = candidateByCgId(view.meta.mirrors);
  const [verdict, receipt] = await Promise.all([
    real ? guard(real.mint).catch(() => null) : Promise.resolve(null),
    view.meta.receiptHash ? store.getReceipt(view.meta.receiptHash) : Promise.resolve(null),
  ]);
  const book = await getPriceBook();
  const four = ["inr", "aed", "gbp", "ngn", "usd", "eur", "php", "kes"].filter((c) => c !== view.fiat).slice(0, 3);
  const homes = [view.fiat, ...four].map((code) => {
    const px = priceIn(book, view.meta.mirrors, code);
    return { code, value: px != null ? view.tokenUi * px : null };
  });
  return (
    <GiftClient
      view={view}
      homes={homes}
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

export function generateStaticParams() {
  return [];
}
