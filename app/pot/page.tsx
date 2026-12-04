import type { Metadata } from "next";
import Link from "next/link";
import Pass from "@/components/Pass";
import { publicPots } from "@/lib/pots";
import { line } from "@/lib/landing";
import "@/components/flows/flows.css";

export const metadata: Metadata = { title: "Group pots", description: "Friends put money into one shared gift, and the couple or family opens it on the day." };
export const revalidate = 60;

const STEPS: [string, string][] = [
  ["You open a pot", "You get a public link and QR for guests, and a private claim link for the couple."],
  ["Guests chip in", "From their phones, in their own currency. In this practice version no wallet is needed; the real version takes dollars (USDC) from a Solana wallet, and card payment is planned."],
  ["The couple opens it", "On the day, with the claim link, like a single gift. A pot can be sealed until a date."],
];

const SAMPLES = [
  { name: "Meera and Arjun", tag: "Example: open", st: "Taking chip-ins", guests: 4, pct: 69, amt: "$120 of $175", note: "Guests in Pune, Dubai, London and Lagos." },
  { name: "Naledi's 30th", tag: "Example: locked", st: "Sealed until 14 Feb", guests: 11, pct: 100, amt: "$310 of $300", note: "Closed to chip-ins. It opens on the day." },
  { name: "The Okafor housewarming", tag: "Example: finished", st: "Opened", guests: 7, pct: 100, amt: "$200 of $200", note: "Opened by the family with their claim link." },
];

export default async function PotIndex() {
  const [pots, gold] = await Promise.all([publicPots(12), line("tether-gold-tokens", "usd", 60).catch(() => null)]);
  return (
    <>
      <section className="table-band pg-head">
        <div className="col">
          <div className="pg">
            <div className="copy">
              <h1>Group pots</h1>
              <p className="lede">Friends put money into one shared gift: gold, a slice of the S&amp;P 500, dollars or Bitcoin. The couple or family opens it on the day. Every guest sees the total in their own currency.</p>
              <div className="row"><Link className="btn btn-primary btn-lg" href="/pot/new">Start a group pot</Link><Link className="btn btn-quiet btn-lg" href="#examples">See examples</Link></div>
            </div>
            <div className="pg-visual">
              {gold && gold.values.length > 4 ? <Pass asset="gold" name="Gold pot" pill="Open" values={gold.values} times={gold.times} fiat="usd" given={120} forLine="Meera and Arjun's wedding" autoplay /> : null}
              <span className="cap">An example pot. Each guest sees the total in their own money.</span>
            </div>
          </div>
        </div>
      </section>
      <section className="fl-page" style={{ paddingTop: 40 }}>
        <div className="col stack" style={{ gap: 28 }}>
          <div className="stack pg-full">
            <h2>How it works</h2>
            <div className="pg-cards">
              {STEPS.map(([t, d], i) => <article key={t} className="pg-card"><span className="n">{i + 1}</span><h3>{t}</h3><p>{d}</p></article>)}
            </div>
          </div>
          <div className="stack pg-full" id="examples">
            <h2>Examples</h2>
            <div className="pot-samples">
              {SAMPLES.map((s) => (
                <article key={s.name} className="pot-sample">
                  <div className="top"><span className="eg">{s.tag}</span><span className="st">{s.st}</span></div>
                  <h3>{s.name}</h3>
                  <div className="bar" role="img" aria-label={`${s.pct} percent of the goal`}><i style={{ width: `${Math.min(100, s.pct)}%` }} /></div>
                  <div className="meta"><span>{s.amt}</span><span>{s.guests} guests</span></div>
                  <p className="small muted">{s.note}</p>
                </article>
              ))}
            </div>
            <p className="small muted">These three are examples, not real pots.</p>
          </div>
          <div className="stack pg-full">
            <h2>Pots open to visit</h2>
            {pots.length ? (
              <ul className="fl-wall">
                {pots.map((p) => (
                  <li key={p.slug}>
                    <span className="n"><Link href={`/pot/${p.slug}`}>{p.names}</Link></span>
                    <span className="a">{p.occasion === "wedding" ? "Wedding pot" : "Group pot"} · {p.chips.length} {p.chips.length === 1 ? "guest" : "guests"}{p.demo ? " · made by the Keepsake team" : ""}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">No pots are listed publicly right now. Pots are private by default: only people with the link can see one.</p>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
