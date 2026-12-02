import Link from "next/link";
import Knot from "./Knot";
import ThemeToggle from "./ThemeToggle";
import { relayerBalance, FLOORS, explorer, relayerConfigured } from "@/lib/solana/relayer";
import { programId } from "@/lib/solana/program";

export default async function SiteFooter() {
  const pid = programId().toBase58();
  const bal = relayerConfigured() ? await relayerBalance() : null;
  const healthy = bal != null && bal >= FLOORS.create;
  return (
    <footer className="site-footer">
      <div className="wide">
        <div className="top">
          <div className="stack" style={{ gap: 14 }}>
            <Link href="/" className="wordmark" style={{ color: "var(--on-velvet)" }}>
              <Knot /> <span>Keepsake</span>
            </Link>
            <p style={{ color: "rgba(255,255,255,.78)", maxWidth: "36ch" }}>
              Give a slice of something real: the S&P 500, gold, Bitcoin or dollars, in a link or a printed card. They open it in their own currency.
            </p>
            <p className="small" style={{ color: "rgba(255,255,255,.72)" }}>
              Prices and history: <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a>. Pool depth and token checks:{" "}
              <a href="https://www.geckoterminal.com" target="_blank" rel="noreferrer">On-chain data provided by GeckoTerminal</a>.
            </p>
          </div>
          <div>
            <h4>Use</h4>
            <ul>
              <li><Link href="/send">Send a gift</Link></li>
              <li><Link href="/g/sample">Open a sample gift</Link></li>
              <li><Link href="/pot/new">Start a group pot</Link></li>
              <li><Link href="/me">My gifts</Link></li>
            </ul>
          </div>
          <div>
            <h4>Read</h4>
            <ul>
              <li><Link href="/docs">Care booklet (docs)</Link></li>
              <li><Link href="/docs#safety">Safety in plain words</Link></li>
              <li><Link href="/docs#data">Data sources</Link></li>
              <li><Link href="/docs#limits">Limits and known issues</Link></li>
            </ul>
          </div>
          <div>
            <h4>About</h4>
            <ul>
              <li><Link href="/pricing">Pricing</Link></li>
              <li><Link href="/docs#program">The gift program</Link></li>
              <li><Link href="/docs#changelog">Changelog</Link></li>
            </ul>
          </div>
        </div>
        <div className="fine">
          <div className="row" style={{ justifyContent: "space-between", gap: 16 }}>
            <span className="row" style={{ gap: 8 }}>
              <span className={`dot ${healthy ? "" : "warn"}`} aria-hidden="true" />
              {bal == null ? "Fee wallet status unavailable" : healthy ? `Fee wallet healthy: ${bal.toFixed(3)} devnet SOL` : `Fee wallet low: ${bal.toFixed(3)} devnet SOL, new gifts paused`}
            </span>
            <ThemeToggle />
          </div>
          <span>
            Gift program (devnet): <a className="mono" href={explorer("address", pid)} target="_blank" rel="noreferrer">{pid}</a>
          </span>
          <span>
            Keepsake is software, not a broker or adviser. Tokenized stocks are issued by Backed Assets (xStocks) and Ondo Global Markets under their own terms; they track the share price but
            aren&apos;t the share itself and carry no voting rights. Prices move: a gift can lose value. Nothing here is investment advice.
          </span>
        </div>
      </div>
    </footer>
  );
}
