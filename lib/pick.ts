// Issuer choice ("why this token"), SPEC 5.1. Pure: takes measured facts, returns a decision.
// The gathering of those facts (Coingecko, Jupiter, RPC) lives in lib/choose.ts.
//
// What drives the decision, all of it measured:
//  - the candidates come from Coingecko's RWA registry (/rwas/{id}?tokens=true): a token the registry
//    does not list for the asset is out, and a registry token we have not reviewed is shown but never picked;
//  - cost is a live Jupiter fill against a reference price built only from sources that are not candidates;
//  - depth is Solana depth within 2% of the price (Coingecko tickers, cost_to_move), not pool TVL.

export type Facts = {
  symbol: string;
  name: string;
  cgId: string;
  mint: string;
  issuer: string;
  decimals: number;
  program: "token" | "token-2022";
  /** Keepsake has reviewed this issuer's terms and the token's powers (catalogue). Registry-only tokens are not vetted. */
  vetted: boolean;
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
  /** Solana depth within about 2% of the price, USD (sum over Coingecko's Solana tickers of the cost to move the price). */
  depthUsd: number | null;
  depthVenues: number | null;
  /** Deprecated alias of depthUsd, kept so older UI code still compiles. */
  poolsUsd: number | null;
  holders: number | null;
  multiplier: number;
};

export type Row = Facts & {
  costVsRefPct: number | null;
  /** The candidate's OWN Coingecko price against the reference, percent: the yardstick offset, visible beside the Jupiter fill. */
  cgVsRefPct?: number | null;
  excluded: string | null;
};
export type Decision = {
  chosen: Row | null; rows: Row[]; refUsd: number | null; rule: string; depthFloorUsd: number;
  /** The top two are closer on cost than the reference sources are to each other, so price did not decide it. */
  tied: boolean;
  /** When nothing passes only because Solana depth is too thin for this size: the gift size (USD) the best token could take now. */
  capUsd: number | null;
  capSymbol: string | null;
  /** How far apart the reference sources are, percent (0 for a single source). A cost inside it is not a real discount or premium. */
  spreadPct?: number;
  /** The reference rests on fewer liquid independent sources than we want: the cost is only a rough guide. */
  refThin?: boolean;
};

export const MIN_DEPTH_USD = 2_500;
/** The Solana depth within 2% must be at least this many times the gift. */
/** Deprecated alias for MIN_DEPTH_USD, kept so the older Docs page compiles. */
export const MIN_POOLS_USD = MIN_DEPTH_USD;
export const DEPTH_MULT = 20;
export const MAX_COST_PCT = 1;
export const MAX_IMPACT_PCT = 1;
export const TIE_PCT = 0.05;

export const depthFloor = (amountUsd: number) => Math.max(MIN_DEPTH_USD, DEPTH_MULT * amountUsd);

export const RULE =
  "Candidates are the tokens we have reviewed for the asset (Keepsake's catalogue). Keep those that Coingecko's RWA registry also lists, whose Coingecko listing matches the mint and decimals, " +
  "that GeckoTerminal doesn't flag, whose issuer terms we have reviewed, that aren't paused and that the recipient may hold. Drop any with less Solana depth " +
  "within 2% of the price than 20 times the gift (at least $2,500), a price impact over 1%, or a cost more than 1% over the reference price. " +
  "The reference is built only from sources that are not candidates (the registry's all-issuers price is shown as a cross-check, not used). Pick the lowest cost; within 0.05%, the deeper Solana market wins, then more holders.";

export function decide(facts: Facts[], refUsd: number | null, opts: { noSwap?: boolean; amountUsd?: number; spreadPct?: number; refThin?: boolean } = {}): Decision {
  const floor = depthFloor(opts.amountUsd ?? 25);
  const rows: Row[] = facts.map((f) => {
    const cost = !opts.noSwap && f.fillUsd != null && refUsd ? (f.fillUsd / refUsd - 1) * 100 : null;
    let excluded: string | null = null;
    if (!f.vetted) excluded = "In Coingecko's registry, but Keepsake hasn't reviewed this issuer's terms";
    else if (!f.eligible) excluded = "Not offered where the recipient lives";
    else if (f.identity.listedByRwa === false) excluded = "Coingecko's RWA registry doesn't list this mint for the asset";
    else if (f.identity.listedByRwa === null && f.identity.cgMintMatch === null) excluded = "Couldn't check Coingecko's registry, so it is left out";
    else if (f.identity.cgMintMatch !== true || f.identity.decimalsMatch === false) excluded = "Coingecko's listing doesn't match this mint";
    else if (f.identity.gtVerified === false) excluded = "Flagged by GeckoTerminal";
    else if (f.paused) excluded = "The issuer has paused transfers";
    else if (!f.termsPublished) excluded = "Issuer terms for gift recipients aren't published";
    else if (f.fillUsd == null) excluded = "No live route for this amount";
    else if (!opts.noSwap && (f.depthUsd == null || f.depthUsd < floor))
      excluded = f.depthUsd == null ? "No depth data, so it is left out" : f.depthVenues ? `Thin pool: ${money(f.depthUsd)} of depth within 2% on Solana, under the ${money(floor)} needed` : "No Solana market data: Coingecko's tickers show no Solana pool for it, so its depth can't be measured";
    else if (!opts.noSwap && f.impactPct != null && f.impactPct > MAX_IMPACT_PCT) excluded = `Moves the price ${f.impactPct.toFixed(1)}% at this amount`;
    else if (cost != null && cost > MAX_COST_PCT) excluded = `Costs more than ${MAX_COST_PCT}% over the reference price`;
    return { ...f, costVsRefPct: cost, cgVsRefPct: f.cgUsd != null && refUsd ? (f.cgUsd / refUsd - 1) * 100 : null, excluded };
  });
  const ok = rows.filter((r) => !r.excluded);
  // Two tokens whose costs differ by less than the reference sources differ from each other are a tie on price.
  const tie = Math.max(TIE_PCT, opts.spreadPct ?? 0);
  ok.sort((a, b) => {
    const ca = a.costVsRefPct ?? 0;
    const cb = b.costVsRefPct ?? 0;
    if (Math.abs(ca - cb) > tie) return ca - cb;
    const pa = a.depthUsd ?? 0, pb = b.depthUsd ?? 0;
    if (pa !== pb) return pb - pa;
    return (b.holders ?? 0) - (a.holders ?? 0);
  });
  const gap01 = ok.length > 1 ? Math.abs((ok[0].costVsRefPct ?? 0) - (ok[1].costVsRefPct ?? 0)) : null;
  const tied = gap01 != null && opts.spreadPct != null && opts.spreadPct > TIE_PCT && gap01 <= tie;
  // No dead end: if the only thing wrong is thin depth, say how big a gift would work right now.
  const thin = rows.filter((r) => r.excluded?.startsWith("Thin pool: ") && r.depthUsd != null && r.depthUsd >= MIN_DEPTH_USD).sort((a, b) => (b.depthUsd ?? 0) - (a.depthUsd ?? 0))[0];
  const capUsd = !ok.length && thin ? Math.floor((thin.depthUsd ?? 0) / DEPTH_MULT) : null;
  return { chosen: ok[0] ?? null, rows, refUsd, rule: RULE, depthFloorUsd: floor, tied, spreadPct: opts.spreadPct ?? 0, refThin: opts.refThin ?? false, capUsd: capUsd && capUsd >= 5 ? capUsd : null, capSymbol: capUsd && capUsd >= 5 ? thin!.symbol : null };
}

export const money = (v: number) =>
  v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v).toLocaleString("en-US")}`;

/** One plain sentence for the receipt, built only from the numbers in the decision. */
export function oneLine(d: Decision, amountUsd: number, short: string): string {
  const c = d.chosen;
  if (!c) {
    if (d.capUsd) return `Right now Solana can take a ${short} gift of up to $${d.capUsd}: the deepest market (${d.capSymbol}) holds ${money(d.rows.find((r) => r.symbol === d.capSymbol)?.depthUsd ?? 0)} within 2% of the price, and we ask for 20 times the gift. Pick $${d.capUsd} or less.`;
    return `No token for ${short} passes our checks right now, so this basket is paused.`;
  }
  const amt = `$${amountUsd % 1 === 0 ? amountUsd : amountUsd.toFixed(2)}`;
  if (c.costVsRefPct == null) return `${amt} stays ${c.symbol} one for one, with no swap.`;
  const p = c.costVsRefPct;
  // A cost smaller than the spread between the reference sources is noise in the yardstick, not a discount or a premium.
  const spread = d.spreadPct ?? 0;
  const costWord =
    Math.abs(p) < 0.01 ? "right at the reference price"
    : d.refThin
      // A thin reference never turns a gap into a discount or a premium: inside its margin it is "in line", outside it is only a difference.
      ? spread > 0 && Math.abs(p) <= spread ? `in line with the reference price (the reference rests on too few independent sources, and Coingecko's registry price sits ${spread.toFixed(2)}% from it)` : `${Math.abs(p).toFixed(1)}% ${p < 0 ? "below" : "above"} a thin reference price, so it is not a discount or a premium`
    : spread > 0 && Math.abs(p) <= spread ? `in line with the reference sources (they differ by ${spread.toFixed(2)}% among themselves)`
    : `${Math.abs(p).toFixed(2)}% ${p < 0 ? "under" : "over"} the reference price`;
  const many = d.rows.filter((r) => !r.excluded).length > 1;
  let s = `${many ? "Best of the tokens that passed" : "Only token that passed"}: ${c.symbol}. ${amt} of it trades ${costWord}`;
  if (c.depthUsd) s += `, and ${money(c.depthUsd)} can trade within 2% of the price on Solana`;
  const thin = d.rows.find((r) => r.mint !== c.mint && (r.excluded?.startsWith("Thin pool: ") || r.excluded?.startsWith("No Solana market data: ")));
  if (d.tied) s += `. Too close to call on price (the reference sources themselves differ by more than the gap), so the deeper market won`;
  if (thin) s += `. ${thin.symbol} was left out: ${thin.excluded!.replace(/^(Thin pool|No Solana market data): /, "")}`;
  return s + ".";
}
