import type { Metadata } from "next";
import { viewerFrom } from "@/lib/views";
import Pass from "@/components/Pass";
import { line } from "@/lib/landing";
import NewPot from "./NewPot";

export const metadata: Metadata = { title: "Start a group pot" };
export const revalidate = 300;

export default async function NewPotPage({ params }: { params: Promise<{ vc: string }> }) {
  const { country } = viewerFrom((await params).vc);
  const gold = await line("tether-gold-tokens", "usd", 60).catch(() => null);
  return (
    <>
      <section className="table-band pg-head">
        <div className="col">
          <div className="pg">
            <div className="copy">
              <h1>Start a group pot</h1>
              <p className="lede">Friends put money into one shared gift, and the couple opens it on the day. You get one link and one QR for the invitation.</p>
            </div>
            <div className="pg-visual">
              {gold && gold.values.length > 4 ? <Pass asset="gold" name="Gold pot" pill="Open" values={gold.values} times={gold.times} fiat="usd" given={120} forLine="Your pot, as guests see it" autoplay /> : null}
              <span className="cap">Guests see a card like this, with the total in their own currency.</span>
            </div>
          </div>
        </div>
      </section>
      <section className="fl-page" style={{ paddingTop: 32 }}>
        <div className="col">
          <NewPot country={country} />
        </div>
      </section>
      <section className="section">
        <div className="col stack">
          <h2>How a pot works</h2>
          <ol className="steps">
            <li><h3>You make the pot</h3><p className="muted">You get two links: the public pot page for guests, and a private claim link for the couple. Keep the claim link safe; it opens the pot.</p></li>
            <li><h3>Guests chip in</h3><p className="muted">From the pot page on their phone. Practice chip-ins need no wallet; real ones need USDC on Solana. Those who already use a Solana wallet can also scan a payment QR or tap a Blink. Each chip-in is recorded with their name and a short note.</p></li>
            <li><h3>The couple opens it</h3><p className="muted">On the day, with the claim link, exactly like a single gift. If you seal it, the program won&apos;t open it before the date.</p></li>
          </ol>
          <p className="small faint">You can close the pot to new chip-ins at any time. If the day is called off, the pot can be cancelled and every guest paid back their own share. You will find the button on the pot page.</p>
        </div>
      </section>
    </>
  );
}
