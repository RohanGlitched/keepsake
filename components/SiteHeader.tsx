"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Knot from "./Knot";
import Sheet from "./Sheet";
import ThemeToggle from "./ThemeToggle";

export const NAV = [
  { href: "/#how", label: "How it works" },
  { href: "/#passes", label: "Gifts" },
  { href: "/time-machine", label: "Time machine" },
  { href: "/#pots", label: "Group pots" },
  { href: "/safety", label: "Safety" },
  { href: "/pricing", label: "Pricing" },
  { href: "/docs", label: "Docs" },
];

export default function SiteHeader() {
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const [openSheet, setOpenSheet] = useState(false);
  const [off, setOff] = useState<string[]>([]);
  useEffect(() => {
    fetch("/api/health").then((r) => r.json()).then((j) => setOff(Array.isArray(j?.capabilities?.off) ? j.capabilities.off : [])).catch(() => {});
  }, []);
  useEffect(() => { setMenu(false); setOpenSheet(false); }, [path]);
  if (path?.startsWith("/card/")) return null;
  const here = (h: string) => (!h.includes("#") && path?.startsWith(h) ? "page" : undefined);
  return (
    <>
      <div className="k-banner no-print" role="region" aria-label="Practice mode notice">
        <div className="wide">
          <span className="dot warn" aria-hidden="true" />
          <span className="k-ban-long">Practice money on Solana devnet. Keepsake is not deployed on mainnet. <Link href="/safety#practice">What that means</Link></span>
          <span className="k-ban-short">Practice money on Solana devnet. <Link href="/safety#practice" aria-label="What practice mode means">?</Link></span>
        </div>
      </div>
      {off.length > 0 && (
        <div className="k-banner no-print" role="region" aria-label="Service notice">
          <div className="wide">
            <span className="dot warn" aria-hidden="true" />
            <span><b>Read-only for now.</b> {off.join(" ")}</span>
          </div>
        </div>
      )}
      <header className="k-nav">
        <div className="wide bar">
          <Link href="/" className="logo" aria-label="Keepsake home"><Knot />Keepsake</Link>
          <nav aria-label="Main">
            <ul>{NAV.map((n) => <li key={n.href}><Link href={n.href} aria-current={here(n.href)}>{n.label}</Link></li>)}</ul>
          </nav>
          <div className="actions">
            <button type="button" className="link-btn hide-sm" style={{ textDecoration: "none", color: "var(--ink-2)", fontWeight: 500, fontSize: 15 }} onClick={() => setOpenSheet(true)}>Open a gift</button>
            <ThemeToggle />
            <Link href="/send" className="btn" prefetch={false}>Send a gift</Link>
            <button type="button" className="icon-btn menu-btn" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(true)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </button>
          </div>
        </div>
      </header>
      {menu && (
        <Sheet title="Menu" onClose={() => setMenu(false)}>
          <nav aria-label="Menu">
            <Link href="/send" prefetch={false}>Send a gift</Link>
            <button type="button" className="link-btn" style={{ textDecoration: "none" }} onClick={() => { setMenu(false); setOpenSheet(true); }}>Open a gift</button>
            {NAV.map((n) => <Link key={n.href} href={n.href}>{n.label}</Link>)}
            <Link href="/me">My gifts</Link>
          </nav>
        </Sheet>
      )}
      {openSheet && <OpenGift onClose={() => setOpenSheet(false)} />}
    </>
  );
}

function OpenGift({ onClose }: { onClose: () => void }) {
  const [v, setV] = useState("");
  const [err, setErr] = useState("");
  const go = () => {
    const m = /\/(g|pot)\/([A-Za-z0-9_-]+)(#[1-9A-HJ-NP-Za-km-z]+)?/.exec(v.trim());
    if (!m) { setErr("Paste the whole link you were sent. It contains /g/ and a long code."); return; }
    onClose();
    window.location.href = `/${m[1]}/${m[2]}${m[3] ?? ""}`;
  };
  return (
    <Sheet title="Open a gift" onClose={onClose}>
      <div className="stack">
        <p className="muted">Paste the link from your message or card. The code after the # stays on this device.</p>
        <div className="field">
          <label htmlFor="gift-link">Gift link</label>
          <input id="gift-link" className="input" value={v} onChange={(e) => { setV(e.target.value); setErr(""); }} placeholder="https://…/g/…#…" />
          {err && <span className="hint" style={{ color: "var(--neg)" }}>{err}</span>}
        </div>
        <button className="btn btn-lg btn-block" onClick={go}>Open it</button>
        <Link href="/g/sample" className="link-btn" onClick={onClose}>No link? Open a sample gift</Link>
      </div>
    </Sheet>
  );
}
