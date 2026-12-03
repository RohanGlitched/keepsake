import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Pass, { type PassAsset } from "@/components/Pass";
import { PageHero } from "@/components/site/Ui";
import { asOf } from "@/components/Attr";
import { getTmSeries } from "@/lib/timemachine";
import { indexFor, parseSpec, tmAsset, tmCompute } from "@/lib/tm";
import { fiatName, formatFiat, formatPct, isFiat } from "@/lib/fiat";

export const revalidate = 3600;
export const dynamicParams = true;
export function generateStaticParams() { return []; }

const d = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

async function load(spec: string) {
  const p = parseSpec(spec);
  const a = p && tmAsset(p.asset);
  if (!p || !a || !isFiat(p.cur)) return null;
  const s = await getTmSeries(a.id, p.cur).catch(() => null);
  if (!s) return null;
  const i = indexFor(s.times, p.ms);
  return { a, s, i, p, r: tmCompute(s, i, p.amount, fiatName(p.cur)) };
}

export async function generateMetadata({ params }: { params: Promise<{ spec: string }> }): Promise<Metadata> {
  const { spec } = await params;
  const x = await load(spec);
  if (!x) return { title: "Gift time machine" };
  const t = `${formatFiat(x.r.given, x.s.fiat)} of ${x.a.short} on ${d(x.r.startMs)} is ${formatFiat(x.r.worth, x.s.fiat)} today`;
  const img = `/api/og?kind=tmr&spec=${encodeURIComponent(spec)}`;
  return { title: t, description: `${formatPct(x.r.pctLocal)} in ${fiatName(x.s.fiat)}, ${formatPct(x.r.pctUsd)} in dollars. Try your own date and currency on Keepsake.`, openGraph: { images: [{ url: img, width: 1200, height: 630, alt: t }] }, twitter: { card: "summary_large_image", images: [img] } };
}

export default async function Result({ params }: { params: Promise<{ spec: string }> }) {
  const x = await load((await params).spec);
  if (!x) notFound();
  const { a, s, i, r } = x;
  const name = fiatName(s.fiat);
  return (
    <>
      <PageHero title={`${formatFiat(r.given, s.fiat)} of ${a.short} would be ${formatFiat(r.worth, s.fiat)} today`} lede={`That is a gift made on ${d(r.startMs)}, shown in ${name}.`} />
      <section className="k-sec" style={{ paddingTop: 8 }}>
        <div className="wide k-tm-out">
          <Pass asset={a.id as PassAsset} name={a.short} fiat={s.fiat} values={s.local.slice(i)} times={s.times.slice(i)} given={r.given} forLine={`${formatFiat(r.given, s.fiat)} on ${d(r.startMs)}`} pill="Then and now" big />
          <div className="k-tm-res">
            <dl className="k-tm-stats">
              <div><dt>Given</dt><dd>{formatFiat(r.given, s.fiat)}</dd></div>
              <div><dt>Worth today</dt><dd>{formatFiat(r.worth, s.fiat)}</dd></div>
              <div><dt>Change in {name}</dt><dd className={r.pctLocal >= 0 ? "pos" : "neg"}>{formatPct(r.pctLocal)}</dd></div>
              <div><dt>Change in dollars</dt><dd className={r.pctUsd >= 0 ? "pos" : "neg"}>{formatPct(r.pctUsd)}</dd></div>
            </dl>
            {r.gap && <p className="k-tm-gap">{r.gap}</p>}
            <div className="k-cta">
              <Link href="/time-machine" className="btn btn-lg">Try your own date</Link>
              <Link href={`/send?basket=${a.basket}`} className="btn btn-lg btn-quiet">Send one like it</Link>
            </div>
            <p className="attr">As of {asOf(s.fetchedAt)}. <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a>. A look back at token prices, not advice.</p>
          </div>
        </div>
      </section>
    </>
  );
}
