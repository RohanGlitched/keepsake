import "server-only";
import crypto from "node:crypto";
import { basketById, type Basket, USDC_MINT } from "./catalogue";
import { candidateAllowed } from "./eligibility";
import { getCoin, getPriceBook, getRwa, getTokenInfo, priceIn } from "./market";
import { referenceFor, solanaDepth, type Reference } from "./cgdata";
import { quoteUsdcTo } from "./jup";
import { readMints } from "./rpc";
import { rawToUi } from "./amount";
import { decide, oneLine, RULE, type Decision, type Facts } from "./pick";
import { cacheGet, cacheSet } from "./cache";
import { fixturesOn } from "./cgfixtures";
import { store } from "./store";

export type Receipt = {
  v: 1 | 2;
  basket: string;
  amountUsd: number;
  country: string;
  at: string;
  refUsd: number | null;
  /** v1 receipts: issuer | exchange. v2: aggregate | other-issuer | spot | peg. */
  refSources: { kind: "issuer" | "exchange" | "aggregate" | "other-issuer" | "spot" | "peg"; label: string; usd: number }[];
  /** v2: how the reference was built, and whether it rests on fewer sources than we want. */
  refMethod?: string;
  refThin?: boolean;
  /** v2: shown beside the reference but not in the median (the registry's all-issuers price includes the Solana tokens). */
  refCrossCheck?: { kind: string; label: string; usd: number } | null;
  /** v2: the reference rests on one source only (bitcoin, euros, dollars). */
  refSingleSource?: boolean;
  /** v2: how far apart the independent reference sources are, percent. */
  refSpreadPct?: number;
  /** v2: set when no token passes only because Solana depth is too thin for this gift size: the size that would work now. */
  capUsd?: number | null;
  /** v2: set when the fills and depth were measured at this gift size (USD) and reused for the asked amount (the quote route). */
  fillMeasuredAtUsd?: number;
  /** v2: the depth floor the pick applied, USD. */
  depthFloorUsd?: number;
  rule: string;
  chosen: string | null;
  line: string;
  rows: Decision["rows"];
  endpoints: string[];
};

const ENDPOINTS = [
  "Coingecko /rwas/{id}?tokens=true (the registry gate; other issuers for the reference; unreviewed Solana tokens shown, never picked)",
  "Coingecko /rwas/markets (the registry's all-issuers price, shown as a cross-check)",
  "Coingecko /simple/price (other issuers on other chains; bitcoin in USD, EUR and XAU)",
  "Coingecko /coins/{id} (mint and decimals of each listing)",
  "Coingecko /coins/{id}/tickers?depth=true (Solana depth within 2%)",
  "Coingecko /onchain/networks/solana/tokens/{mint}/info (verification, holders)",
  "Jupiter /swap/v1/quote (USDC to token, read only)",
  "Solana RPC getMultipleAccounts (mint extensions, pause flag, UI multiplier)",
];

export type ChooseStatus = "ok" | "no-token" | "key-missing" | "data-unavailable";
export const cgKeyPresent = () => Boolean(process.env.COINGECKO_API_KEY) || fixturesOn();

async function gather(b: Basket, amountUsd: number, country: string): Promise<{ facts: Facts[]; ref: Reference; anyCoingecko: boolean }> {
  const [rwa, mints, ref, price] = await Promise.all([
    b.rwaId ? getRwa(b.rwaId) : Promise.resolve(null),
    readMints(b.candidates.map((c) => c.mint)),
    referenceFor(b),
    getPriceBook(),
  ]);
  const registry = (rwa?.data?.tokens ?? []).filter((t) => t.platforms?.solana);
  const registryMints = new Set(registry.map((t) => t.platforms.solana));
  const facts = await Promise.all(
    b.candidates.map(async (c): Promise<Facts> => {
      const [coin, info, depth, q] = await Promise.all([
        getCoin(c.cgId),
        getTokenInfo(c.mint),
        c.mint === USDC_MINT ? Promise.resolve(null) : solanaDepth(c.cgId, c.mint),
        // Keyless demo: the recording has no Jupiter quote, and a live one against Dec 3 prices would drift (and can fail the 1% cost rule). The fill is the recorded Coingecko price.
        fixturesOn() && c.mint !== USDC_MINT ? Promise.resolve(null) : quoteUsdcTo(c.mint, amountUsd),
      ]);
      const st = mints[c.mint];
      const plat = coin.data?.detail_platforms?.solana;
      const mult = st?.multiplier ?? 1;
      const recordedUsd = priceIn(price, c.cgId, "usd");
      const ui = q ? rawToUi(q.outRaw, c.decimals, mult) : fixturesOn() && recordedUsd ? amountUsd / recordedUsd : 0;
      const depthUsd = c.mint === USDC_MINT ? null : depth?.depthUsd ?? null;
      return {
        symbol: c.symbol, name: c.name, cgId: c.cgId, mint: c.mint, issuer: c.issuer, decimals: c.decimals, program: c.program,
        vetted: true,
        termsPublished: c.termsPublished,
        eligible: candidateAllowed(c, country),
        paused: st ? st.paused : null,
        identity: {
          cgMintMatch: plat ? plat.contract_address === c.mint : coin.data ? false : null,
          decimalsMatch: plat?.decimal_place != null ? plat.decimal_place === c.decimals : null,
          gtVerified: info.data ? Boolean(info.data.gt_verified) : null,
          listedByRwa: b.rwaId ? (rwa?.data ? registryMints.has(c.mint) : null) : null,
        },
        cgUsd: priceIn(price, c.cgId, "usd"),
        fillUsd: ui > 0 ? amountUsd / ui : null,
        impactPct: q?.impactPct ?? (ui > 0 && fixturesOn() ? 0 : null),
        route: q?.route ?? (ui > 0 && fixturesOn() ? "recorded price, no live swap" : null),
        hops: q?.hops ?? (ui > 0 && fixturesOn() ? 1 : null),
        depthUsd, depthVenues: depth?.venues ?? null, poolsUsd: depthUsd,
        holders: info.data?.holders?.count ?? null,
        multiplier: mult,
      };
    }),
  );
  // Registry tokens on Solana that we have not reviewed: shown with the reason, never picked.
  const known = new Set(b.candidates.map((c) => c.mint));
  for (const t of registry) {
    const mint = t.platforms.solana;
    if (known.has(mint)) continue;
    facts.push({
      symbol: t.symbol.toUpperCase(), name: t.name, cgId: t.id, mint, issuer: t.issuer_details?.name ?? "Unknown issuer", decimals: 0, program: "token-2022",
      vetted: false, termsPublished: false, eligible: true, paused: null,
      identity: { cgMintMatch: true, decimalsMatch: null, gtVerified: null, listedByRwa: true },
      cgUsd: null, fillUsd: null, impactPct: null, route: null, hops: null, depthUsd: null, depthVenues: null, poolsUsd: null, holders: null, multiplier: 1,
    });
  }
  const anyCoingecko = facts.some((f) => f.cgUsd != null) || (rwa?.data != null);
  return { facts, ref, anyCoingecko };
}

/** When the current rule text (lib/pick.ts RULE) replaced the earlier ones. Receipts are immutable, so older ones are labelled, not rewritten. */
export const RULE_RETIRED_ON = "2026-12-03";

/**
 * Which rule a stored receipt was made under. `rule: "retired"` (with `retiredOn`) means it was written under an earlier rule
 * (for example "50 times the gift" and the registry's all-issuers price inside the median), so it must not be read next to the
 * current method text. The hash on chain still matches it; only the rule it records is no longer the one in force.
 */
export function receiptRuleStatus(r: Pick<Receipt, "v" | "rule">): { rule: "current" } | { rule: "retired"; retiredOn: string; note: string } {
  if (r.v === 2 && r.rule === RULE) return { rule: "current" };
  return { rule: "retired", retiredOn: RULE_RETIRED_ON, note: `Written under an earlier rule, retired on ${RULE_RETIRED_ON}. The receipt is unchanged and its hash still matches; the rule in force now is on /docs/method.` };
}

export function receiptHash(r: Receipt) {
  return crypto.createHash("sha256").update(JSON.stringify(r)).digest("hex");
}

export type Chosen = { receipt: Receipt; hash: string };
export type ChooseOutcome =
  | { status: "ok" | "no-token"; receipt: Receipt; hash: string }
  | { status: "key-missing" | "data-unavailable"; message: string };

/**
 * Decide which token fills a basket for this amount and country, and write the receipt (cached 60 s).
 * A receipt is only minted for a real decision: with the Coingecko key missing or Coingecko unreachable there is
 * nothing to record, and the outcome says which of the two it is.
 *
 * `shared` (the quote route): the live Jupiter fills and every other measurement are taken once per basket and country at $25 and
 * reused for any amount from $5 to $125, because nothing in the pick depends on the amount in that range (the depth floor is
 * $2,500 up to a $125 gift, and price impact at these sizes is a hundredth of a percent). The receipt is still written for the
 * asked amount, with `fillMeasuredAtUsd` saying so. Real gifts (the send flow) measure at their own amount.
 */
export async function chooseDetailed(basketId: string, amountUsd: number, country: string, opts: { shared?: boolean } = {}): Promise<ChooseOutcome | null> {
  const b = basketById(basketId);
  if (!b) return null;
  if (!cgKeyPresent()) return { status: "key-missing", message: "Coingecko key missing: set COINGECKO_API_KEY to see live picks and prices." };
  const amt = Math.round(amountUsd * 100) / 100;
  const key = `v2:${basketId}:${amt}:${country}`;
  const hit = await cacheGet<Chosen>("choose", key, 60_000);
  if (hit && Date.now() - hit.fetchedAt < 60_000) return { status: hit.data.receipt.chosen ? "ok" : "no-token", ...hit.data };
  const calcAmt = opts.shared && amt >= 5 && amt <= 125 ? 25 : amt;
  const gkey = `g1:${basketId}:${calcAmt}:${country}`;
  const ghit = await cacheGet<Awaited<ReturnType<typeof gather>>>("gather", gkey, 60_000);
  let gathered = ghit && Date.now() - ghit.fetchedAt < 60_000 ? ghit.data : null;
  if (!gathered) {
    gathered = await gather(b, calcAmt, country);
    if (gathered.anyCoingecko && gathered.ref.refUsd != null) await cacheSet("gather", gkey, gathered);
  }
  const { facts, ref, anyCoingecko } = gathered;
  if (!anyCoingecko || ref.refUsd == null) {
    return { status: "data-unavailable", message: "Coingecko didn't answer, so there is no live pick right now. Try again in a minute." };
  }
  const noSwap = b.candidates.every((c) => c.mint === USDC_MINT);
  const d = decide(facts, ref.refUsd, { noSwap, amountUsd: amt, spreadPct: ref.spreadPct, refThin: ref.thin && b.family !== "cash" && b.family !== "bitcoin" });
  const receipt: Receipt = {
    v: 2,
    basket: b.id,
    amountUsd: amt,
    country,
    at: new Date().toISOString(),
    refUsd: ref.refUsd,
    refSources: ref.sources,
    refMethod: ref.method,
    refThin: ref.thin,
    refCrossCheck: ref.crossCheck,
    refSingleSource: ref.singleSource,
    refSpreadPct: Math.round(ref.spreadPct * 100) / 100,
    capUsd: d.capUsd,
    ...(calcAmt !== amt ? { fillMeasuredAtUsd: calcAmt } : {}),
    depthFloorUsd: d.depthFloorUsd,
    rule: d.rule,
    chosen: d.chosen?.symbol ?? null,
    line: oneLine(d, amt, b.short),
    rows: d.rows,
    endpoints: ENDPOINTS,
  };
  const out = { receipt, hash: receiptHash(receipt) };
  await cacheSet("choose", key, out);
  for (let i = 0; i < 2; i++) {
    try {
      await store.putReceipt(out.hash, receipt);
      break;
    } catch {
      /* retry once, then carry on: the pick is still valid for the person asking */
    }
  }
  return { status: d.chosen ? "ok" : "no-token", ...out };
}

/** The pick and its receipt, or null when there is no live decision to record (key missing, Coingecko down, unknown basket). */
export async function choose(basketId: string, amountUsd: number, country: string): Promise<Chosen | null> {
  const r = await chooseDetailed(basketId, amountUsd, country);
  return r && (r.status === "ok" || r.status === "no-token") ? { receipt: r.receipt, hash: r.hash } : null;
}
