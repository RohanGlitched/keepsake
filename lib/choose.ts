import "server-only";
import crypto from "node:crypto";
import { basketById, type Basket, USDC_MINT } from "./catalogue";
import { candidateAllowed } from "./eligibility";
import { getCoin, getPools, getPriceBook, getRwa, getTickers, getTokenInfo, median, priceIn } from "./market";
import { quoteUsdcTo } from "./jup";
import { readMints } from "./rpc";
import { rawToUi } from "./amount";
import { decide, oneLine, type Decision, type Facts } from "./pick";
import { cacheGet, cacheSet } from "./cache";
import { store } from "./store";

export type Receipt = {
  v: 1;
  basket: string;
  amountUsd: number;
  country: string;
  at: string;
  refUsd: number | null;
  refSources: { kind: "issuer" | "exchange"; label: string; usd: number }[];
  rule: string;
  chosen: string | null;
  line: string;
  rows: Decision["rows"];
  endpoints: string[];
};

const ENDPOINTS = [
  "Coingecko /rwas/{id}?tokens=true",
  "Coingecko /coins/{id}",
  "Coingecko /simple/price",
  "Coingecko /coins/{id}/tickers?depth=true",
  "GeckoTerminal /onchain/networks/solana/tokens/{mint}/info",
  "GeckoTerminal /onchain/networks/solana/tokens/{mint}/pools",
  "Jupiter /swap/v1/quote (USDC → token)",
  "Solana RPC getMultipleAccounts (mint extensions, pause flag, UI multiplier)",
];

async function gather(b: Basket, amountUsd: number, country: string): Promise<{ facts: Facts[]; refUsd: number | null; refSources: Receipt["refSources"] }> {
  const [book, rwa, mints] = await Promise.all([
    getPriceBook(),
    b.rwaId ? getRwa(b.rwaId) : Promise.resolve(null),
    readMints(b.candidates.map((c) => c.mint)),
  ]);
  const rwaMints = new Set((rwa?.data?.tokens ?? []).map((t) => t.platforms?.solana).filter(Boolean));
  const facts = await Promise.all(
    b.candidates.map(async (c): Promise<Facts> => {
      const isCash = c.mint === USDC_MINT;
      const [coin, info, pools, q] = await Promise.all([
        getCoin(c.cgId),
        getTokenInfo(c.mint),
        isCash ? Promise.resolve(null) : getPools(c.mint),
        quoteUsdcTo(c.mint, amountUsd),
      ]);
      const st = mints[c.mint];
      const plat = coin.data?.detail_platforms?.solana;
      const mult = st?.multiplier ?? 1;
      const ui = q ? rawToUi(q.outRaw, c.decimals, mult) : 0;
      return {
        symbol: c.symbol, name: c.name, cgId: c.cgId, mint: c.mint, issuer: c.issuer, decimals: c.decimals, program: c.program,
        termsPublished: c.termsPublished,
        eligible: candidateAllowed(c, country),
        paused: st ? st.paused : null,
        identity: {
          cgMintMatch: plat ? plat.contract_address === c.mint : coin.data ? false : null,
          decimalsMatch: plat?.decimal_place != null && st ? plat.decimal_place === st.decimals : null,
          gtVerified: info.data ? Boolean(info.data.gt_verified) : null,
          listedByRwa: b.rwaId ? (rwa?.data ? rwaMints.has(c.mint) : null) : null,
        },
        cgUsd: priceIn(book, c.cgId, "usd"),
        fillUsd: ui > 0 ? amountUsd / ui : null,
        impactPct: q?.impactPct ?? null,
        route: q?.route ?? null,
        hops: q?.hops ?? null,
        poolsUsd: pools?.data ? pools.data.reduce((s, p) => s + Number(p.reserve_in_usd || 0), 0) : null,
        holders: info.data?.holders?.count ?? null,
        multiplier: mult,
      };
    }),
  );

  // Reference price: median of every issuer's Coingecko price for this asset, plus the top
  // centralised-exchange prices for the lead token (volume order), so no single issuer sets it.
  const refSources: Receipt["refSources"] = [];
  for (const c of b.candidates) {
    const p = priceIn(book, c.cgId, "usd");
    if (p) refSources.push({ kind: "issuer", label: `${c.symbol} on Coingecko`, usd: p });
  }
  for (const id of b.referenceIds ?? []) {
    const p = priceIn(book, id, "usd");
    if (p) refSources.push({ kind: "issuer", label: `${id} spot on Coingecko`, usd: p });
  }
  if (b.family !== "cash") {
    const t = await getTickers(b.candidates[0].cgId);
    const cex = (t.data?.tickers ?? [])
      .filter((x) => !x.is_anomaly && !x.is_stale && x.converted_last?.usd > 0 && !/swap|dex|raydium|orca|meteora|jupiter|uniswap|phoenix/i.test(x.market.identifier + x.market.name))
      .slice(0, 3);
    for (const x of cex) refSources.push({ kind: "exchange", label: `${x.market.name} ${x.base}/${x.target}`, usd: x.converted_last.usd });
  }
  return { facts, refUsd: median(refSources.map((r) => r.usd)), refSources };
}

export function receiptHash(r: Receipt) {
  return crypto.createHash("sha256").update(JSON.stringify(r)).digest("hex");
}

/** Decide which token fills a basket for this amount and country, and write the receipt. Cached 60 s. */
export async function choose(basketId: string, amountUsd: number, country: string): Promise<{ receipt: Receipt; hash: string } | null> {
  const b = basketById(basketId);
  if (!b) return null;
  const amt = Math.round(amountUsd * 100) / 100;
  const key = `${basketId}:${amt}:${country}`;
  const hit = await cacheGet<{ receipt: Receipt; hash: string }>("choose", key, 60_000);
  if (hit && Date.now() - hit.fetchedAt < 60_000) return hit.data;
  const { facts, refUsd, refSources } = await gather(b, amt, country);
  const d = decide(facts, refUsd, { noSwap: b.family === "cash" });
  const receipt: Receipt = {
    v: 1,
    basket: b.id,
    amountUsd: amt,
    country,
    at: new Date().toISOString(),
    refUsd,
    refSources,
    rule: d.rule,
    chosen: d.chosen?.symbol ?? null,
    line: oneLine(d, amt, b.short),
    rows: d.rows,
    endpoints: ENDPOINTS,
  };
  const out = { receipt, hash: receiptHash(receipt) };
  await cacheSet("choose", key, out);
  await store.putReceipt(out.hash, receipt).catch(() => {});
  return out;
}
