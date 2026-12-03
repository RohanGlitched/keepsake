import { fiatName, formatFiat, formatPct } from "@/lib/fiat";

/** Why a gift grew more or less in the viewer's currency than in dollars, in one plain sentence. */
export function gapSentence(fiat: string, pctFiat: number | null, pctUsd: number | null): string | null {
  if (fiat === "usd" || pctFiat == null || pctUsd == null) return null;
  const cur = fiatName(fiat);
  const gap = pctFiat - pctUsd;
  if (Math.abs(gap) < 1) return `It moved about the same in ${cur} and in dollars, because the ${cur} held steady against the dollar.`;
  return gap > 0
    ? `It grew more in ${cur} than in dollars, because the ${cur} lost ground against the dollar. The same dollars are now worth more ${cur}.`
    : `It grew less in ${cur} than in dollars, because the ${cur} gained ground against the dollar. The same dollars now buy fewer ${cur}.`;
}

/** The lead insight: the value in the viewer's currency, the change in it and in dollars, and why they differ. */
export default function GrowthInsight(p: { fiat: string; value: number | null; given: number | null; pctFiat: number | null; pctUsd: number | null; since: string; yearSentence?: string | null }) {
  const cur = fiatName(p.fiat);
  const sentence = gapSentence(p.fiat, p.pctFiat, p.pctUsd);
  const showUsd = p.fiat !== "usd" && p.pctUsd != null;
  const cls = (n: number | null) => (n == null ? "" : n >= 0 ? " pos" : " neg");
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="fl-stats">
        <div><span className="k">Given on {p.since}</span><span className="v">{formatFiat(p.given, p.fiat)}</span></div>
        <div><span className="k">Worth today</span><span className="v">{formatFiat(p.value, p.fiat)}</span></div>
        <div><span className="k">Change in {cur}</span><span className={`v${cls(p.pctFiat)}`}>{formatPct(p.pctFiat)}</span></div>
        <div><span className="k">{showUsd ? "Change in dollars" : "In dollars"}</span><span className={`v${cls(p.pctUsd)}`}>{showUsd || p.fiat === "usd" ? formatPct(p.pctFiat != null && p.fiat === "usd" ? p.pctFiat : p.pctUsd) : "—"}</span></div>
      </div>
      {sentence && <p className="fl-why-sentence">{sentence}</p>}
      {p.yearSentence && <p className="small fl-faint">Over the last year: {p.yearSentence}</p>}
    </div>
  );
}

/** The same gift in four currencies. */
export function FourHomes({ homes, current }: { homes: { code: string; value: number | null }[]; current: string }) {
  if (homes.length < 2) return null;
  return (
    <div className="fl-card">
      <h3>The same gift, four homes</h3>
      <p className="fl-faint small">Everyone sees the gift in the money they use. This is today&apos;s value in four of them.</p>
      <ul className="fl-homes">
        {homes.map((h) => (
          <li key={h.code} aria-current={h.code === current ? "true" : undefined}>
            <span>{fiatName(h.code)}</span>
            <b>{formatFiat(h.value, h.code)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
