import { fiatName, formatFiat, formatPct } from "@/lib/fiat";
import { fiatWord } from "./copy";

/** Why a gift grew more or less in the viewer's currency than in dollars, in one plain sentence. */
export function gapSentence(fiat: string, pctFiat: number | null, pctUsd: number | null): string | null {
  if (fiat === "usd" || pctFiat == null || pctUsd == null) return null;
  const w = fiatWord(fiatName(fiat));
  const gap = pctFiat - pctUsd;
  if (Math.abs(gap) < 1) return `It moved about the same in ${w.many} and in dollars, because the ${w.one} held steady against the dollar.`;
  return gap > 0
    ? `It grew more in ${w.many} than in dollars, because the ${w.one} lost ground against the dollar. The same dollars are now worth more ${w.many}.`
    : `It grew less in ${w.many} than in dollars, because the ${w.one} gained ground against the dollar. The same dollars now buy fewer ${w.many}.`;
}

/**
 * The one hero pair: the change in the viewer's currency and in dollars, over one stated period (since the gift
 * was given). A gift under a day old shows "Just given" instead of a gain it has not had.
 */
export default function GrowthInsight(p: {
  fiat: string; value: number | null; given: number | null; pctFiat: number | null; pctUsd: number | null; since: string;
  justGiven?: boolean; sender?: string | null; basketName: string; yearSentence?: string | null; converted?: string | null;
}) {
  const cur = fiatName(p.fiat);
  const sentence = p.converted ? null : gapSentence(p.fiat, p.pctFiat, p.pctUsd);
  const usdToo = p.fiat !== "usd" && p.pctUsd != null;
  const cls = (n: number | null) => (n == null ? "" : n >= 0 ? " pos" : " neg");
  const word = (n: number) => (n >= 0 ? "Up" : "Down");
  if (p.justGiven) {
    return (
      <div className="fl-hero">
        <span className="fl-just">Just given</span>
        <p className="basis">Worth <b>{formatFiat(p.value, p.fiat)}</b> today, about what {p.sender ? (p.sender === "Your guests" ? "your guests" : p.sender) : "the sender"} paid. The change shows once it has had a day to move.</p>
        {p.yearSentence && <div className="fl-year"><b>The market, not your gift</b><p className="small fl-faint">{p.basketName.charAt(0).toUpperCase() + p.basketName.slice(1)} over the last 12 months: {p.yearSentence}</p></div>}
      </div>
    );
  }
  return (
    <div className="fl-hero">
      <div className="row1">
        <span className={`chg${cls(p.pctFiat)}`}>{p.pctFiat != null ? `${word(p.pctFiat)} ${formatPct(Math.abs(p.pctFiat)).replace(/^[+-]/, "")}` : "No change yet"} since {p.since}</span>
      </div>
      <p className="basis">Given as <b>{formatFiat(p.given, p.fiat)}</b>, worth <b>{formatFiat(p.value, p.fiat)}</b> today{usdToo && p.pctUsd != null ? <>. In dollars it is <b>{word(p.pctUsd).toLowerCase()} {formatPct(Math.abs(p.pctUsd)).replace(/^[+-]/, "")}</b> over the same time.</> : "."}</p>
      {sentence && <p className="fl-why-sentence">{sentence}</p>}
      {p.converted && <p className="fl-why-sentence">{p.converted}</p>}
      {p.yearSentence && <div className="fl-year"><b>The market, not your gift</b><p className="small fl-faint">{p.basketName.charAt(0).toUpperCase() + p.basketName.slice(1)} over the last 12 months: {p.yearSentence}</p></div>}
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
