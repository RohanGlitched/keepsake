// Pure maths for the Coingecko-driven parts of a gift. No network, no server-only: unit-tested.
import type { AssetFamily } from "./catalogue";
import type { Ticker } from "./market";

export type RefSource = { kind: "aggregate" | "other-issuer" | "spot" | "peg"; label: string; usd: number };
export type Reference = {
  refUsd: number | null;
  /** The sources the median is taken over. */
  sources: RefSource[];
  /** Shown beside the reference as a cross-check only; never part of the median (the registry row includes the Solana candidates). */
  crossCheck: RefSource | null;
  /** True when the reference rests on one source only (bitcoin, euros, dollars). */
  singleSource: boolean;
  /** (highest - lowest) / median of the sources kept, in percent: how far the independent sources disagree. With fewer than 3 market sources: the gap to the registry's all-issuers price. 0 for a single-source reference with no such price. */
  spreadPct: number;
  thin: boolean;
  method: string;
};

export type OtherPrice = { id: string; label: string; usd: number; volUsd?: number | null };
/**
 * Which other-issuer tokens may vote: filter FIRST (no price, per-gram or per-share variants and stale quotes that sit more
 * than OUTLIER_PCT from the anchor, no real volume), THEN rank by volume and cap. Capping first would let junk tokens use up
 * the slots and push useful ones out. A missing volume field (recorded fixtures) is not held against a token.
 */
export function selectOthers(cands: OtherPrice[], anchorUsd: number | null): OtherPrice[] {
  const priced = cands.filter((c) => ok(c.usd));
  const m0 = anchorUsd && anchorUsd > 0 ? anchorUsd : med(priced.map((c) => c.usd));
  return priced
    .filter((c) => m0 == null || Math.abs(c.usd / m0 - 1) * 100 <= OUTLIER_PCT)
    .filter((c) => c.volUsd == null || c.volUsd >= MIN_LIQUID_USD)
    .sort((a, b) => (b.volUsd ?? 0) - (a.volUsd ?? 0))
    .slice(0, OTHER_CAP);
}

export type RefInputs = {
  family: AssetFamily;
  /** Coingecko's asset-level price for the RWA (all issuers together), when the asset has an RWA entry. */
  aggregateUsd: number | null;
  /** The same asset issued by other companies on other chains. NaN or <= 0 entries are dropped. */
  others: { label: string; usd: number }[];
  btcUsd: number | null;
  btcXau: number | null;
  btcEur: number | null;
  /** Euro basket: the reference is the EUR/USD rate, not the dollar peg. */
  euro?: boolean;
};

/** Sources further than this from the median of all sources are dropped (per-gram or per-share variants, stale quotes). */
export const OUTLIER_PCT = 10;
/** A reference needs at least this many liquid, non-candidate market sources (spot gold, when present, comes on top of them). */
export const MIN_SOURCES = 3;
/** A token with less 24h volume than this is not a market, so it does not vote on the reference. */
export const MIN_LIQUID_USD = 10_000;
/** At most this many other-issuer tokens vote, most liquid first. */
export const OTHER_CAP = 8;

const ok = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
function med(xs: number[]) {
  const s = xs.slice().sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Reference price from sources that are not the Solana candidates, so no candidate sets its own yardstick.
 * Stocks and ETFs: the same asset issued by other companies on other chains (median). The registry's all-issuers
 * price is a displayed cross-check only. Gold: spot gold implied by bitcoin in USD and XAU, plus other gold tokens.
 * Bitcoin, dollars and euros each have one source (bitcoin, the 1:1 peg, EUR/USD implied by bitcoin).
 */
export function buildReference(i: RefInputs): Reference {
  const sources: RefSource[] = [];
  let method = "";
  if (i.family === "cash") {
    if (i.euro && ok(i.btcUsd) && ok(i.btcEur)) {
      sources.push({ kind: "spot", label: "EUR/USD implied by bitcoin's price in dollars and in euros", usd: i.btcUsd / i.btcEur });
      method = "Euro rate implied by bitcoin's price in USD and in EUR, both from /simple/price.";
    } else {
      sources.push({ kind: "peg", label: "1 US dollar", usd: 1 });
      method = "The 1:1 dollar peg.";
    }
    return { refUsd: sources[0].usd, sources, crossCheck: null, singleSource: true, spreadPct: 0, thin: false, method: method + " One source only: there is no second independent price for it." };
  }
  if (i.family === "bitcoin") {
    if (ok(i.btcUsd)) sources.push({ kind: "spot", label: "Bitcoin on Coingecko", usd: i.btcUsd });
    return { refUsd: med(sources.map((s) => s.usd)), sources, crossCheck: null, singleSource: true, spreadPct: 0, thin: sources.length < 1, method: "Bitcoin's own Coingecko price, one source only. The wrapped tokens are measured against it." };
  }
  if (i.family === "gold") {
    if (ok(i.btcUsd) && ok(i.btcXau)) sources.push({ kind: "spot", label: "Spot gold implied by bitcoin in USD and in XAU", usd: i.btcUsd / i.btcXau });
  }
  // The registry's all-issuers price includes the Solana candidates, so it is shown as a cross-check, not used.
  const crossCheck: RefSource | null = ok(i.aggregateUsd) ? { kind: "aggregate", label: "Coingecko RWA asset price, all issuers (includes the Solana tokens; not in the median)", usd: i.aggregateUsd } : null;
  for (const o of i.others) if (ok(o.usd)) sources.push({ kind: "other-issuer", label: o.label, usd: o.usd });
  // Gold: spot gold (bitcoin in USD over bitcoin in XAU) is the anchor the others are checked against, because many gold tokens are
  // priced per gram or per milligram and can outnumber the per-ounce ones. Everything else: the median of what we have.
  const spot = sources.find((x) => x.kind === "spot");
  const m0 = spot ? spot.usd : med(sources.map((x) => x.usd));
  const kept = m0 == null ? sources : sources.filter((x) => Math.abs(x.usd / m0 - 1) * 100 <= OUTLIER_PCT);
  const dropped = sources.length - kept.length;
  sources.length = 0;
  sources.push(...kept);
  const min = MIN_SOURCES;
  method =
    i.family === "gold"
      ? "Median of spot gold (bitcoin's price in USD divided by its price in XAU) and other issuers' gold tokens on other chains. Coingecko's all-issuers asset price is shown as a cross-check but is not in the median, because it includes the Solana tokens."
      : "Median of the same asset issued by other companies on other chains, as Coingecko prices each. Coingecko's all-issuers asset price is shown as a cross-check but is not in the median, because it includes the Solana tokens.";
  if (dropped) method += ` ${dropped} source${dropped > 1 ? "s" : ""} more than ${OUTLIER_PCT}% from the median (other units or stale quotes) ${dropped > 1 ? "were" : "was"} dropped.`;
  const mid = med(sources.map((s) => s.usd));
  let spreadPct = mid && sources.length > 1 ? ((Math.max(...sources.map((s) => s.usd)) - Math.min(...sources.map((s) => s.usd))) / mid) * 100 : 0;
  const markets = sources.filter((x) => x.kind !== "spot").length;
  // Too few independent sources to measure their own spread: use the gap to Coingecko's all-issuers registry price instead (shown, not voted),
  // so a cost smaller than that gap is never read as a discount or a premium.
  if (markets < min && crossCheck && mid) spreadPct = Math.max(spreadPct, Math.abs(crossCheck.usd / mid - 1) * 100);
  if (markets < min) method += ` Only ${markets} liquid independent market source${markets === 1 ? "" : "s"} left${sources.some((x) => x.kind === "spot") ? " besides spot" : ""}; we want at least ${min}, so there are too few independent sources to call the price exact.`;
  return { refUsd: mid, sources, crossCheck, singleSource: sources.length === 1, spreadPct, thin: markets < min, method };
}

/**
 * Solana depth within about 2% of the price: for every ticker that is the token's OWN pool (its mint is the
 * base side), the smaller of the cost to move the price
 * up or down 2%, summed. Pairs where the token is only the quote side (other tokens' pools) are not counted.
 * Anomalous and stale tickers are skipped.
 */
export function depthOf(tickers: Ticker[], mint: string): { depthUsd: number; venues: number } {
  const m = mint.toUpperCase();
  let depthUsd = 0;
  let venues = 0;
  for (const t of tickers) {
    if (t.is_anomaly || t.is_stale) continue;
    // On Solana DEX pools Coingecko gives the mint address as the ticker's base. Exchange and other-chain tickers use
    // a symbol there, so matching the address keeps this to Solana (coin_id would match every venue).
    if (t.base?.toUpperCase() !== m) continue;
    const up = t.cost_to_move_up_usd;
    const down = t.cost_to_move_down_usd;
    if (typeof up !== "number" || typeof down !== "number") continue;
    depthUsd += Math.min(up, down);
    venues++;
  }
  return { depthUsd, venues };
}

export type FiatGapOut = {
  fiat: string; yearPctFiat: number | null; yearPctUsd: number | null; fxMovePct: number | null; sentence: string | null; from: number | null; to: number | null;
};

const pct = (v: number) => `${v >= 0 ? "+" : "-"}${Math.abs(v).toFixed(1)}%`;

/** Year growth in a local currency against dollars, and how much of the difference is the currency moving. */
export function fiatGapOf(fiat: string, fiatLabel: string, local: [number, number][], usd: [number, number][]): FiatGapOut {
  const empty = { fiat, yearPctFiat: null, yearPctUsd: null, fxMovePct: null, sentence: null, from: null, to: null };
  if (local.length < 2 || usd.length < 2) return empty;
  const lf = local[0][1], ll = local[local.length - 1][1];
  const uf = usd[0][1], ul = usd[usd.length - 1][1];
  if (!(lf > 0 && ll > 0 && uf > 0 && ul > 0)) return empty;
  const yearPctFiat = (ll / lf - 1) * 100;
  const yearPctUsd = (ul / uf - 1) * 100;
  const fxMovePct = ((ll / ul) / (lf / uf) - 1) * 100;
  let sentence: string | null = null;
  if (fiat !== "usd") {
    const w = Math.abs(fxMovePct) < 0.3 ? "stayed about level against the dollar" : `${fxMovePct > 0 ? "weakened" : "strengthened"} ${Math.abs(fxMovePct).toFixed(1)}% against the dollar`;
    sentence = `${pct(yearPctFiat)} in ${fiatLabel} terms vs ${pct(yearPctUsd)} in US dollar terms, because the ${fiatLabel} ${w}`;
  }
  return { fiat, yearPctFiat, yearPctUsd, fxMovePct, sentence, from: local[0][0], to: local[local.length - 1][0] };
}
