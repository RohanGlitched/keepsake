import type { Metadata } from "next";
import Link from "next/link";
import { publicPots } from "@/lib/pots";
import "@/components/flows/flows.css";

export const metadata: Metadata = { title: "Group pots", description: "Friends put money into one shared gift, and the couple or family opens it on the day." };
export const revalidate = 60;

export default async function PotIndex() {
  const pots = await publicPots(12);
  return (
    <>
      <section className="table-band" style={{ padding: "40px 0 32px" }}>
        <div className="col stack">
          <h1>Group pots</h1>
          <p className="lede">Friends put money into one shared gift: gold, a slice of the S&amp;P 500, dollars or Bitcoin. The couple or family opens it on the day. Every guest sees the total in their own currency.</p>
          <div className="row"><Link className="btn btn-primary btn-lg" href="/pot/new">Start a group pot</Link></div>
        </div>
      </section>
      <section className="fl-page" style={{ paddingTop: 32 }}>
        <div className="col stack">
          <h2>How it works</h2>
          <ol className="fl-steps-n">
            <li><span><strong>You open a pot</strong> and get a public link and QR for guests, and a private claim link for the couple.</span></li>
            <li><span><strong>Guests chip in</strong> from their phones. In this practice version no wallet is needed; the real version takes dollars (USDC) from a Solana wallet, and card payment is planned.</span></li>
            <li><span><strong>The couple opens it</strong> on the day with the claim link, like a single gift.</span></li>
          </ol>
          <h2>Pots open to visit</h2>
          {pots.length ? (
            <ul className="fl-wall">
              {pots.map((p) => (
                <li key={p.slug}>
                  <span className="n"><Link href={`/pot/${p.slug}`}>{p.names}</Link></span>
                  <span className="a">{p.occasion === "wedding" ? "Wedding pot" : "Group pot"} · {p.chips.length} {p.chips.length === 1 ? "guest" : "guests"}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No pots are listed publicly right now. Pots are private by default: only people with the link can see one.</p>
          )}
        </div>
      </section>
    </>
  );
}
