import type { Metadata } from "next";
import Link from "next/link";
import counts from "@/docs/counts.json";
import { PageHero, SectionHead } from "@/components/site/Ui";

export const metadata: Metadata = { title: "About", description: "Why Keepsake exists, what it is made of and where it is going." };

export default function About() {
  return (
    <>
      <PageHero title="About Keepsake" lede="A way to give someone a small, real piece of the world's markets, in a link, without asking them to learn anything first." />

      <section className="k-sec">
        <div className="wide k-two top">
          <div>
            <SectionHead title="Why it exists">
              Sending money across borders is easy. Giving someone a first investment is not. A cousin in Pune or a student in Lagos does not want a seed phrase. They want to open a message and see what they were given, in the money they spend.
            </SectionHead>
            <p className="muted">Gift cards are a dead end and stock gifting apps stop at the border. Keepsake uses tokenized assets on Solana, which can be held by anyone with a phone, and hides everything the recipient should not need to know.</p>
          </div>
          <ul className="k-list">
            {[
              ["The person you give to does one thing.", "They tap a link and press one button."],
              ["The number is theirs.", "It is shown in their own currency, with the currency move named."],
              ["Nothing is hidden.", "Falls are shown as clearly as gains, and the limits are on the Safety page."],
            ].map(([b, t]) => <li key={b}><span><strong>{b}</strong> {t}</span></li>)}
          </ul>
        </div>
      </section>

      <section className="k-sec alt">
        <div className="wide">
          <SectionHead title="What it is made of">A small set of parts, each doing one job.</SectionHead>
          <div className="k-safe">
            {[
              ["The gift program", "Our own Solana program, written in Rust with Pinocchio. It holds the vault, enforces the date and handles cancels and refunds. " + counts.program.tests + " tests, including real mainnet token accounts."],
              ["Coingecko data", "Price, history, 73 currencies, the issuer map that guards against fake tokens, and the receipt behind each pick."],
              ["The website", "Next.js pages stored at the edge, so a visitor opens a gift without waiting on a server."],
              ["Blinks and Solana Pay", "A pot can take a chip-in from a link in a feed or a QR on a printed invitation."],
              ["A fee wallet", "Pays network costs so the person opening needs none, and only signs transactions our server built."],
              ["A keeper", "A scheduled job that does the chores anyone could do: opening accepted gifts after their date and refunding cancelled pots."],
            ].map(([t, d]) => <article key={t} className="tile"><h3>{t}</h3><p>{d}</p></article>)}
          </div>
        </div>
      </section>

      <section className="k-sec">
        <div className="wide k-two top">
          <SectionHead title="Where it is going">
            Keepsake is built for the Long Tail hackathon, Consumer track, run by Coingecko and Superteam. It runs on Solana devnet on purpose: practice money, and it is not deployed on mainnet. This is what a mainnet version would need first.
          </SectionHead>
          <ol className="k-tsteps">
            <li><b>Sign-in proven on real devices.</b><span>Google and email sign-in is offered today, with skip-and-keep-on-this-phone as the fallback. Before real money it needs a full test on many phones.</span></li>
            <li><b>Separate upgrade signers.</b><span>The upgrade authority is already a 2-of-3 multisig, but one developer holds all three keys. Before any real money the members must be separate people.</span></li>
            <li><b>A real purchase.</b><span>Practice mode mints a look-alike token. Mainnet buys the real one at the best live price.</span></li>
            <li><b>An outside review.</b><span>A security review of the program before mainnet.</span></li>
          </ol>
        </div>
        <div className="wide" style={{ marginTop: 32 }}>
          <div className="k-cta">
            <Link href="/try" className="btn btn-lg">Try it without a wallet</Link>
            <Link href="/docs" className="btn btn-lg btn-quiet">Read the docs</Link>
            <a href="https://github.com/RohanGlitched/keepsake" target="_blank" rel="noreferrer" className="btn btn-lg btn-quiet">Source code</a>
          </div>
          <p className="attr" style={{ marginTop: 18 }}>
            Prices and history: <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a>.
          </p>
        </div>
      </section>
    </>
  );
}
