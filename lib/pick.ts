// Issuer choice ("why this token"), SPEC 5.1. Pure: takes measured facts, returns a decision.
// The gathering of those facts (Coingecko, Jupiter, RPC) lives in lib/choose.ts.

export type Facts = {
  symbol: string;
  name: string;
  cgId: string;
  mint: string;
  issuer: string;
  decimals: number;
  program: "token" | "token-2022";
  termsPublished: boolean;
  eligible: boolean;
  paused: boolean | null;
  identity: { cgMintMatch: boolean | null; decimalsMatch: boolean | null; gtVerified: boolean | null; listedByRwa: boolean | null };
  cgUsd: number | null;
  /** USD paid per UI token for the gift amount, from a live Jupiter quote with the effective UI multiplier. */
  fillUsd: number | null;
  impactPct: number | null;
  route: string | null;
  hops: number | null;
  poolsUsd: number | null;
  holders: number | null;
  multiplier: number;
};

export type Row = Facts & { costVsRefPct: number | null; excluded: string | null };
export type Decision = { chosen: Row | null; rows: Row[]; refUsd: number | null; rule: string };

export const MIN_POOLS_USD = 100_000;
export const MAX_COST_PCT = 1;
export const TIE_PCT = 0.05;

export const RULE =
  "Keep tokens whose issuer publishes holder terms, whose Coingecko listing matches the mint and decimals, that GeckoTerminal verifies, " +
  "that aren't paused and that the recipient may hold. Drop any whose Solana pools hold under $100k or whose cost is more than 1% above the " +
  "reference price. Pick the lowest cost against the reference; within 0.05%, the deeper pools win, then more holders.";

export function decide(facts: Facts[], refUsd: number | null, opts: { noSwap?: boolean } = {}): Decision {
  const rows: Row[] = facts.map((f) => {
    const cost = f.fillUsd != null && refUsd ? (f.fillUsd / refUsd - 1) * 100 : null;
    let excluded: string | null = null;
    if (!f.eligible) excluded = "Not offered where the recipient lives";
    else if (f.paused) excluded = "The issuer has paused transfers";
    else if (!f.termsPublished) excluded = "Issuer terms for gift recipients aren't published";
    else if (f.identity.cgMintMatch === false || f.identity.decimalsMatch === false) excluded = "Coingecko's listing doesn't match this mint";
    else if (f.identity.gtVerified === false) excluded = "Not verified on GeckoTerminal";
    else if (f.fillUsd == null) excluded = "No live route for this amount";
    else if (!opts.noSwap && (f.poolsUsd ?? 0) < MIN_POOLS_USD) excluded = `Solana pools hold under $${MIN_POOLS_USD / 1000}k`;
    else if (cost != null && cost > MAX_COST_PCT) excluded = `Costs more than ${MAX_COST_PCT}% over the reference price`;
    return { ...f, costVsRefPct: cost, excluded };
  });
  const ok = rows.filter((r) => !r.excluded);
  ok.sort((a, b) => {
    const ca = a.costVsRefPct ?? 0;
    const cb = b.costVsRefPct ?? 0;
    if (Math.abs(ca - cb) > TIE_PCT) return ca - cb;
    const pa = a.poolsUsd ?? 0, pb = b.poolsUsd ?? 0;
    if (pa !== pb) return pb - pa;
    return (b.holders ?? 0) - (a.holders ?? 0);
  });
  return { chosen: ok[0] ?? null, rows, refUsd, rule: RULE };
}

const money = (v: number) =>
  v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v)}`;

/** One plain sentence for the receipt, built only from the numbers in the decision. */
export function oneLine(d: Decision, amountUsd: number, short: string): string {
  const c = d.chosen;
  if (!c) return `No token for ${short} passes our checks right now, so this basket is paused.`;
  const others = d.rows.filter((r) => r.mint !== c.mint);
  const amt = `$${amountUsd % 1 === 0 ? amountUsd : amountUsd.toFixed(2)}`;
  const costWord = (p: number | null) =>
    p == null ? "" : Math.abs(p) < 0.01 ? "right at the reference price" : `${Math.abs(p).toFixed(2)}% ${p < 0 ? "below" : "above"} the reference price`;
  let s = `We chose ${c.symbol}: ${amt} of it costs ${costWord(c.costVsRefPct)}`;
  if (c.poolsUsd) s += `, and its Solana pools hold ${money(c.poolsUsd)}`;
  const worst = others.filter((o) => o.fillUsd != null && o.costVsRefPct != null).sort((a, b) => (b.costVsRefPct ?? 0) - (a.costVsRefPct ?? 0))[0];
  if (worst && worst.costVsRefPct != null && c.costVsRefPct != null) {
    const gap = worst.costVsRefPct - c.costVsRefPct;
    if (gap > 5 && worst.fillUsd && c.fillUsd) {
      s += `. The same ${amt} of ${worst.symbol} would cost ${(worst.fillUsd / (d.refUsd ?? c.fillUsd)).toFixed(1)}× the price`;
      if (worst.poolsUsd != null) s += `: its pools hold ${money(worst.poolsUsd)}`;
    } else if (gap > 0.01) {
      s += `. ${worst.symbol} would cost ${gap.toFixed(2)}% more`;
    }
  }
  return s + ".";
}
