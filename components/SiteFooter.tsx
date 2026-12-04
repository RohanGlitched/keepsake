import Link from "next/link";
import Knot from "./Knot";
import { programId } from "@/lib/solana/program";
import { explorer } from "@/lib/solana/relayer";

const COLS: { h: string; links: [string, string][] }[] = [
  { h: "Use", links: [["Send a gift", "/send"], ["Try it without a wallet", "/try"], ["Open a sample gift", "/g/sample"], ["Start a group pot", "/pot/new"], ["My gifts", "/me"]] },
  { h: "Learn", links: [["How it works", "/#how"], ["Gift time machine", "/time-machine"], ["What you can give", "/#passes"], ["Safety in plain words", "/safety"], ["Pricing", "/pricing"], ["About", "/about"]] },
  { h: "Docs", links: [["Overview", "/docs"], ["Method", "/docs/method"], ["Data sources", "/docs/data"], ["Actions and API", "/docs/api"], ["Limits", "/docs/limits"]] },
  { h: "Check our work", links: [["Check a token", "/docs/check"], ["Read a receipt", "/docs/method#receipts"], ["Changelog", "/docs/changelog"], ["Status", "/status"], ["Gift program on Explorer", explorer("address", programId().toBase58())]] },
];

export default function SiteFooter() {
  return (
    <footer className="k-footer">
      <div className="wide">
        <div className="fgrid">
          <div>
            <Link href="/" className="logo" aria-label="Keepsake home"><Knot />Keepsake</Link>
            <p className="about">Give a slice of the S&amp;P 500, gold, Bitcoin or dollars as a link. They open it on their phone, in their own currency.</p>
            <p className="attr" style={{ marginTop: 14 }}>
              Prices and history: <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a>.
            </p>
          </div>
          {COLS.map((c) => (
            <div key={c.h}>
              <h2>{c.h}</h2>
              <ul>
                {c.links.map(([l, h]) => (
                  <li key={l}>{h.startsWith("http") ? <a href={h} target="_blank" rel="noreferrer">{l}</a> : <Link href={h} prefetch={h === "/send" ? false : undefined}>{l}</Link>}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="fine">
          <span>
            Prices, history and token checks: <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a>. Pool depth:{" "}
            <a href="https://www.geckoterminal.com" target="_blank" rel="noreferrer">On-chain data provided by GeckoTerminal</a>.
          </span>
          <span>
            Keepsake is software, not a broker or adviser. Tokenized stocks are issued by third parties under their own terms. They follow a share price but are not the share, and they are not
            available in every country. Prices move, so a gift can lose value. Nothing here is investment advice.
          </span>
          <div className="fbot">
            <span>Keepsake is in practice mode on Solana&apos;s test network. Built for the Long Tail hackathon, Consumer track.</span>
            <a href="https://github.com/RohanGlitched/keepsake" target="_blank" rel="noreferrer">Source code</a>
          </div>
        </div>
      </div>
    </footer>
  );
}
