"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Knot from "./Knot";
import Sheet from "./Sheet";

const NAV = [
  { href: "/#how", label: "How it works" },
  { href: "/pot/new", label: "Registries" },
  { href: "/pricing", label: "Pricing" },
  { href: "/docs", label: "Docs" },
];

export default function SiteHeader() {
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const [openSheet, setOpenSheet] = useState(false);
  useEffect(() => { setMenu(false); setOpenSheet(false); }, [path]);
  const isCard = path?.startsWith("/card/");
  if (isCard) return null;
  return (
    <>
      <div className="practice-bar no-print">
        <div className="wide">
          <span aria-hidden="true">●</span>
          <span>
            Practice mode: gifts are real transactions on Solana devnet, priced off live mainnet prices. <Link href="/docs#practice">What this means</Link>
          </span>
        </div>
      </div>
      <header className="site-header">
        <div className="wide bar">
          <Link href="/" className="wordmark" aria-label="Keepsake home">
            <Knot />
            <span>Keepsake</span>
          </Link>
          <nav className="nav" aria-label="Main">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined}>{n.label}</Link>
            ))}
          </nav>
          <div className="header-actions">
            <button className="link-btn hide-sm" onClick={() => setOpenSheet(true)}>Open a gift</button>
            <Link href="/send" className="btn btn-primary btn-sm">Send a gift</Link>
            <button className="btn btn-quiet btn-sm menu-btn" aria-expanded={menu} onClick={() => setMenu(true)}>Menu</button>
          </div>
        </div>
      </header>
      {menu && (
        <Sheet title="Menu" onClose={() => setMenu(false)}>
          <nav aria-label="Menu">
            <Link href="/send">Send a gift</Link>
            <button className="link-btn" style={{ display: "flex", width: "100%", minHeight: 52, fontSize: 18, textDecoration: "none", borderBottom: "1px solid var(--line)" }} onClick={() => { setMenu(false); setOpenSheet(true); }}>Open a gift</button>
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
  const router = useRouter();
  const [v, setV] = useState("");
  const [err, setErr] = useState("");
  const go = () => {
    const m = /\/(g|pot)\/([A-Za-z0-9_-]+)(#[1-9A-HJ-NP-Za-km-z]+)?/.exec(v.trim());
    if (!m) { setErr("Paste the whole link you were sent. It starts with the site address and contains /g/."); return; }
    onClose();
    window.location.href = `/${m[1]}/${m[2]}${m[3] ?? ""}`;
    void router;
  };
  return (
    <Sheet title="Open a gift" onClose={onClose}>
      <div className="stack">
        <h3>Open a gift</h3>
        <p className="muted">Paste the link from your message or card. The part after # is the key; it stays in this browser.</p>
        <div className="field">
          <label htmlFor="gift-link">Gift link</label>
          <input id="gift-link" className="input" value={v} onChange={(e) => { setV(e.target.value); setErr(""); }} placeholder="https://…/g/…#…" autoFocus />
          {err && <span className="hint" style={{ color: "var(--bad)" }}>{err}</span>}
        </div>
        <button className="btn btn-primary btn-block" onClick={go}>Open it</button>
        <Link href="/g/sample" className="link-btn" onClick={onClose}>No link? Open a sample gift</Link>
      </div>
    </Sheet>
  );
}
