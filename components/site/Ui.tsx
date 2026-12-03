import Link from "next/link";

/** Heading block used at the top of every section. */
export function SectionHead({ title, children, center = false, id }: { title: string; children?: React.ReactNode; center?: boolean; id?: string }) {
  return (
    <div className={`k-sh${center ? " c" : ""}`}>
      <h2 id={id}>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  );
}

/** A folded detail, for the technical words. */
export function Fold({ summary, children }: { summary: string; children: React.ReactNode }) {
  return (
    <details className="k-fold">
      <summary>{summary}</summary>
      <div className="k-fold-body">{children}</div>
    </details>
  );
}

export function Icon({ name }: { name: "lock" | "globe" | "shield" | "chart" | "clock" | "vault" | "mail" | "user" | "key" | "swap" | "check" | "print" | "qr" | "pot" | "bolt" | "link" | "wave" | "eye" }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, viewBox: "0 0 24 24", "aria-hidden": true };
  switch (name) {
    case "lock": return <svg {...p}><rect x="5" y="11" width="14" height="9" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>;
    case "globe": return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 2.6 2.6 15.4 0 18M12 3c-2.6 2.6-2.6 15.4 0 18" /></svg>;
    case "shield": return <svg {...p}><path d="M12 3l8 3v6c0 4.4-3.2 7.8-8 9-4.8-1.2-8-4.6-8-9V6z" /><path d="M8.5 12l2.5 2.5 4.5-5" /></svg>;
    case "chart": return <svg {...p}><path d="M3 17l5-5 4 4 8-9" /></svg>;
    case "clock": return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
    case "vault": return <svg {...p}><rect x="4" y="4" width="16" height="16" rx="3" /><circle cx="12" cy="12" r="3.5" /><path d="M12 8.5V4M12 20v-3.5" /></svg>;
    case "mail": return <svg {...p}><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M3.5 7l8.5 6 8.5-6" /></svg>;
    case "user": return <svg {...p}><circle cx="12" cy="8" r="3.6" /><path d="M5 20c.8-3.6 3.6-5.4 7-5.4s6.2 1.8 7 5.4" /></svg>;
    case "key": return <svg {...p}><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M16 7l3 3" /></svg>;
    case "swap": return <svg {...p}><path d="M4 8h14l-3-3M20 16H6l3 3" /></svg>;
    case "check": return <svg {...p}><path d="M5 12.5l4.5 4.5L19 7" /></svg>;
    case "print": return <svg {...p}><path d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2" /><rect x="6" y="14" width="12" height="7" rx="1" /></svg>;
    case "qr": return <svg {...p}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><path d="M14 14h3v3M21 14v.01M14 21h.01M17 21h4v-4" /></svg>;
    case "pot": return <svg {...p}><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.4" /><path d="M3 19c.6-3 3-4.6 6-4.6s5.4 1.6 6 4.6M16 14.5c2.4 0 4.2 1.2 5 3.5" /></svg>;
    case "bolt": return <svg {...p}><path d="M13 3L5 13h6l-1 8 8-10h-6z" /></svg>;
    case "link": return <svg {...p}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>;
    case "wave": return <svg {...p}><path d="M2 12h3l2-6 4 12 3-9 2 3h6" /></svg>;
    case "eye": return <svg {...p}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>;
  }
}

/** Standard hero for inner pages (docs, pricing, safety, about). */
export function PageHero({ title, lede, children, crumb }: { title: string; lede: string; children?: React.ReactNode; crumb?: { href: string; label: string } }) {
  return (
    <section className="k-ph">
      <div className="wide">
        {crumb && <Link href={crumb.href} className="k-crumb">{crumb.label}</Link>}
        <h1>{title}</h1>
        <p className="lede">{lede}</p>
        {children}
      </div>
    </section>
  );
}

/** Top of a docs page. */
export function DocHead({ title, lede }: { title: string; lede: string }) {
  return (
    <header className="k-dh">
      <h1>{title}</h1>
      <p className="lede">{lede}</p>
    </header>
  );
}

export function Cite() {
  return (
    <p className="attr">
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a>.{" "}
      <a href="https://www.geckoterminal.com" target="_blank" rel="noreferrer">On-chain data provided by GeckoTerminal</a>
    </p>
  );
}
