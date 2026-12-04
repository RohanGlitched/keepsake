import { describe, expect, it } from "vitest";
import { decide, oneLine, depthFloor, type Facts } from "@/lib/pick";
import { buildReference, depthOf, fiatGapOf } from "@/lib/cgmath";
import type { Ticker } from "@/lib/market";
import { buildSeries, yearOf, tmCompute } from "@/lib/tm";

const base = (o: Partial<Facts>): Facts => ({
  symbol: "A", name: "A", cgId: "a", mint: "m", issuer: "i", decimals: 8, program: "token-2022", vetted: true, termsPublished: true, eligible: true, paused: false,
  identity: { cgMintMatch: true, decimalsMatch: true, gtVerified: true, listedByRwa: true },
  cgUsd: 100, fillUsd: 100, impactPct: 0, route: "x", hops: 1, depthUsd: 80_000, depthVenues: 10, poolsUsd: 80_000, holders: 1000, multiplier: 1, ...o,
});

describe("data-driven pick", () => {
  const xstock = base({ symbol: "NVDAx", mint: "x", fillUsd: 149.6, depthUsd: 100_000 });
  const ondo = base({ symbol: "NVDAon", mint: "o", fillUsd: 149.9, depthUsd: 40_000, holders: 2000 });

  it("picks the cheapest token and says nothing about multiples", () => {
    const d = decide([xstock, ondo], 149.8, { amountUsd: 25 });
    expect(d.chosen?.symbol).toBe("NVDAx");
    expect(oneLine(d, 25, "NVIDIA")).not.toMatch(/×|2\.2/);
  });

  it("changes the pick when the depth data changes", () => {
    const before = decide([xstock, ondo], 149.8, { amountUsd: 25 });
    expect(before.chosen?.symbol).toBe("NVDAx");
    // the xStock's Solana pools thin out: its depth falls under the floor, Ondo's is still fine
    const after = decide([{ ...xstock, depthUsd: 900, poolsUsd: 900 }, ondo], 149.8, { amountUsd: 25 });
    expect(after.chosen?.symbol).toBe("NVDAon");
    expect(after.rows.find((r) => r.symbol === "NVDAx")?.excluded).toMatch(/Thin pool: \$900 of depth within 2% on Solana, under the \$2,500 needed/);
    expect(oneLine(after, 25, "NVIDIA")).toMatch(/Only token that passed: NVDAon/);
    expect(oneLine(after, 25, "NVIDIA")).toMatch(/NVDAx was left out: \$900/);
  });

  it("changes the pick with the amount, because the depth floor scales with the gift", () => {
    const mid = base({ symbol: "PAXG", mint: "p", fillUsd: 3743, depthUsd: 4_400 });
    const deep = base({ symbol: "XAUt0", mint: "t", fillUsd: 3750, depthUsd: 21_000 });
    expect(depthFloor(25)).toBe(2_500);
    expect(depthFloor(100)).toBe(2_500);
    expect(depthFloor(300)).toBe(6_000);
    expect(decide([mid, deep], 3739, { amountUsd: 100 }).chosen?.symbol).toBe("PAXG");
    expect(decide([mid, deep], 3739, { amountUsd: 300 }).chosen?.symbol).toBe("XAUt0");
  });

  it("never dead-ends: when only thin depth blocks a gift it says how big a gift works now", () => {
    const only = base({ symbol: "PAXG", mint: "p", fillUsd: 3743, depthUsd: 4_459 });
    const d = decide([only], 3739, { amountUsd: 300 });
    expect(d.chosen).toBeNull();
    expect(d.capUsd).toBe(222);
    expect(oneLine(d, 300, "gold")).toMatch(/up to \$222/);
    expect(oneLine(d, 300, "gold")).not.toMatch(/paused/);
  });

  it("calls a tie when the reference sources disagree more than the winning margin", () => {
    const a = base({ symbol: "PAXG", mint: "p", fillUsd: 3743.2, depthUsd: 4_500 });
    const b = base({ symbol: "XAUt0", mint: "t", fillUsd: 3746.0, depthUsd: 17_000 });
    const noSpread = decide([a, b], 3749, { amountUsd: 25, spreadPct: 0 });
    expect(noSpread.chosen?.symbol).toBe("PAXG");
    const wide = decide([a, b], 3749, { amountUsd: 25, spreadPct: 1.3 });
    expect(wide.chosen?.symbol).toBe("XAUt0");
    expect(wide.tied).toBe(true);
    expect(oneLine(wide, 25, "gold")).toMatch(/Too close to call/);
  });

  it("uses Coingecko's registry as a gate", () => {
    const delisted = { ...xstock, identity: { ...xstock.identity, listedByRwa: false } };
    const d = decide([delisted, ondo], 149.8, { amountUsd: 25 });
    expect(d.chosen?.symbol).toBe("NVDAon");
    expect(d.rows[0].excluded).toMatch(/registry/);
  });

  it("fails closed when Coingecko's identity data is missing, and never picks an unvetted registry token", () => {
    const blind = { ...xstock, identity: { cgMintMatch: null, decimalsMatch: null, gtVerified: null, listedByRwa: null } };
    expect(decide([blind], 149.8, { amountUsd: 25 }).chosen).toBeNull();
    const stranger = base({ symbol: "NVDA", mint: "s", vetted: false, fillUsd: 100 });
    const d = decide([stranger], 149.8, { amountUsd: 25 });
    expect(d.chosen).toBeNull();
    expect(d.rows[0].excluded).toMatch(/hasn't reviewed/);
  });

  it("drops a token that costs far more than the reference, even with deep pools", () => {
    const d = decide([base({ fillUsd: 222, depthUsd: 500_000 })], 149.8, { amountUsd: 25 });
    expect(d.chosen).toBeNull();
    expect(d.rows[0].excluded).toMatch(/more than 1%/);
  });

  it("breaks ties within 0.05% on depth, then holders", () => {
    const a = base({ symbol: "A", mint: "a", fillUsd: 100.0, depthUsd: 20_000 });
    const b = base({ symbol: "B", mint: "b", fillUsd: 100.03, depthUsd: 90_000 });
    expect(decide([a, b], 100, { amountUsd: 25 }).chosen?.symbol).toBe("B");
  });

  it("never picks a paused mint, a token the recipient can't hold, or one without published terms", () => {
    const d = decide([base({ symbol: "P", mint: "p", paused: true }), base({ symbol: "E", mint: "e", eligible: false }), base({ symbol: "T", mint: "t", termsPublished: false }), base({ symbol: "OK", mint: "ok", fillUsd: 100.1 })], 100, { amountUsd: 25 });
    expect(d.chosen?.symbol).toBe("OK");
    expect(d.rows.filter((r) => r.excluded).length).toBe(3);
  });

  it("says the basket is paused when nothing passes", () => {
    const d = decide([base({ fillUsd: 110 })], 100, { amountUsd: 25 });
    expect(d.chosen).toBeNull();
    expect(oneLine(d, 25, "gold")).toMatch(/paused/);
  });

  it("holds dollars one for one with no swap and no price comparison", () => {
    const d = decide([base({ symbol: "USDC", mint: "u", fillUsd: 1, depthUsd: null, poolsUsd: null })], 1, { noSwap: true, amountUsd: 25 });
    expect(d.chosen?.symbol).toBe("USDC");
    expect(d.chosen?.costVsRefPct).toBeNull();
    expect(oneLine(d, 25, "dollars")).toMatch(/one for one, with no swap/);
    expect(oneLine(d, 25, "dollars")).not.toMatch(/chose/i);
  });
});

describe("reference price", () => {
  it("is built from non-candidate sources and drops other-unit variants", () => {
    const r = buildReference({
      family: "gold", aggregateUsd: 3739.4, btcUsd: 51_567, btcXau: 13.73, btcEur: 47_660,
      others: [{ label: "XAUT", usd: 3738.9 }, { label: "KAU per gram", usd: 120.9 }, { label: "GGBR per mg", usd: 3.74 }, { label: "GLDY", usd: 3753.3 }, { label: "PGOLD", usd: 3733 }],
    });
    expect(r.sources.some((s) => s.usd < 1000)).toBe(false);
    expect(r.refUsd).toBeGreaterThan(3735);
    expect(r.refUsd).toBeLessThan(3760);
    expect(r.method).toMatch(/dropped/);
    expect(r.thin).toBe(false);
    expect(r.sources.some((s) => s.kind === "aggregate")).toBe(false);
    expect(r.crossCheck?.usd).toBe(3739.4);
  });
  it("keeps the registry's all-issuers price out of the median, so it cannot equal the median by construction", () => {
    const r = buildReference({ family: "stock", aggregateUsd: 738.31, others: [{ label: "a", usd: 730 }, { label: "b", usd: 736 }, { label: "c", usd: 741 }], btcUsd: null, btcXau: null, btcEur: null });
    expect(r.refUsd).toBe(736);
    expect(r.crossCheck?.usd).toBe(738.31);
    expect(r.sources.length).toBe(3);
  });
  it("flags a stock reference resting on too few sources", () => {
    const r = buildReference({ family: "stock", aggregateUsd: 150, others: [], btcUsd: null, btcXau: null, btcEur: null });
    expect(r.thin).toBe(true);
  });
  it("says plainly that bitcoin, euros and dollars rest on one source each", () => {
    const btc = buildReference({ family: "bitcoin", aggregateUsd: null, others: [], btcUsd: 51_567, btcXau: null, btcEur: null });
    const usd = buildReference({ family: "cash", aggregateUsd: null, others: [], btcUsd: null, btcXau: null, btcEur: null });
    const eur = buildReference({ family: "cash", euro: true, aggregateUsd: null, others: [], btcUsd: 51_567, btcXau: null, btcEur: 47_660 });
    for (const r of [btc, usd, eur]) {
      expect(r.singleSource).toBe(true);
      expect(r.method).toMatch(/one source only/i);
    }
  });
  it("uses the 1:1 peg for dollars and EUR/USD implied by bitcoin for euros", () => {
    const usd = buildReference({ family: "cash", aggregateUsd: null, others: [], btcUsd: 51_567, btcXau: null, btcEur: 47_660 });
    expect(usd.refUsd).toBe(1);
    const eur = buildReference({ family: "cash", euro: true, aggregateUsd: null, others: [], btcUsd: 51_567, btcXau: null, btcEur: 47_660 });
    expect(eur.refUsd).toBeCloseTo(1.0820, 3);
  });
});

describe("Solana depth from tickers", () => {
  const T = (o: Partial<Ticker>): Ticker => ({ base: "X", target: "Y", market: { name: "m", identifier: "m" }, converted_last: { usd: 1 }, converted_volume: { usd: 1 }, bid_ask_spread_percentage: 0.1, ...o });
  it("counts only the token's own pools: not pairs where it is only the quote side, nor anomalies, stale or other chains", () => {
    const mint = "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh";
    const d = depthOf(
      [
        T({ base: mint.toUpperCase(), cost_to_move_up_usd: 50_000, cost_to_move_down_usd: 40_000 }),
        T({ base: mint.toUpperCase(), target: "SOL", cost_to_move_up_usd: 7_000, cost_to_move_down_usd: 9_000 }),
        // another token's pool, quoted in this one: not this token's depth
        T({ base: "SOL", target: mint.toUpperCase(), cost_to_move_up_usd: 21_000, cost_to_move_down_usd: 22_000 }),
        T({ base: mint.toUpperCase(), cost_to_move_up_usd: 99_999, cost_to_move_down_usd: 99_999, is_anomaly: true }),
        T({ base: "NVDAX", target: "USD", cost_to_move_up_usd: 299_000, cost_to_move_down_usd: 250_000 }),
        T({ base: "0XC845", target: "0XA0B8", cost_to_move_up_usd: 20_000, cost_to_move_down_usd: 20_000 }),
      ],
      mint,
    );
    expect(d).toEqual({ depthUsd: 47_000, venues: 2 });
  });
});

describe("currency gap", () => {
  it("explains a rupee gain bigger than the dollar gain by the rupee weakening", () => {
    // price in USD rises 7.9%; the rupee goes from 84.00 to 87.00 per dollar (about 3.6% weaker)
    const usd: [number, number][] = [[0, 100], [1, 107.9]];
    const inr: [number, number][] = [[0, 100 * 84], [1, 107.9 * 87]];
    const g = fiatGapOf("inr", "Indian rupee", inr, usd);
    expect(g.yearPctUsd).toBeCloseTo(7.9, 1);
    expect(g.yearPctFiat).toBeCloseTo(11.7, 0);
    expect(g.fxMovePct).toBeCloseTo(3.57, 1);
    expect(g.sentence).toMatch(/\+11\.\d% in Indian rupee terms vs \+7\.9% in US dollar terms, because the Indian rupee weakened 3\.\d% against the dollar/);
  });
  it("has no sentence for dollars", () => {
    const s: [number, number][] = [[0, 100], [1, 110]];
    expect(fiatGapOf("usd", "US dollar", s, s).sentence).toBeNull();
  });
});

describe("time machine series (R3: one aligned series, one live point)", () => {
  const D = 86_400_000;
  const t0 = Date.UTC(2025, 11, 4);
  const days = (n: number) => Array.from({ length: n }, (_, i) => t0 + i * D);
  it("drops today's partial day, ends on the live point and keeps the implied rate at about the real one", () => {
    const ts = days(10);
    const usd: [number, number][] = ts.map((t, i) => [t, 100 + i]);
    const inr: [number, number][] = ts.map((t, i) => [t, (100 + i) * 92.5]);
    const nowT = ts[9] + 10 * 3600_000; // 10:00 UTC on the last day; that day's 00:00 point is partial and must go
    const s = buildSeries("sp", "inr", inr, usd, { t: nowT, local: 109.5 * 93, usd: 109.5 }, 0, false);
    expect(s.times.length).toBe(10); // 9 whole days + now
    expect(s.times[s.times.length - 1]).toBe(nowT);
    const fx = s.local[9] / s.usd[9];
    expect(fx).toBeCloseTo(93, 6); // the live rate, not 106 from mixing instants
    expect(s.rateOk).toBe(true);
    expect(yearOf(s)!.pctUsd).toBeCloseTo((109.5 / 100 - 1) * 100, 6);
  });
  it("suppresses the currency sentence when the implied rate is more than 1% off the live one", () => {
    const ts = days(10);
    const usd: [number, number][] = ts.map((t) => [t, 100]);
    const inr: [number, number][] = ts.map((t) => [t, 100 * 106]); // series implies 106 per dollar
    const s = buildSeries("btc", "inr", inr, usd, { t: ts[9] + 3600_000, local: 100 * 93, usd: 100 }, 0, false);
    expect(s.rateOk).toBe(false);
    expect(tmCompute(s, 0, 1000, "rupee").gap).toBeNull();
  });
});

describe("same-issuer sources are not independent", () => {
  it("skips other-chain tokens by the issuer of a candidate", async () => {
    const { otherIssuerTokens } = await import("@/lib/cgdata");
    const t = (id: string, symbol: string, issuer: string) => ({ id, symbol, name: id, platforms: { ethereum: "0x1" }, issuer_details: { id: issuer, name: issuer } });
    const r = otherIssuerTokens([t("tether-gold", "XAUT", "Tether"), t("pax-gold-eth", "PAXG", "Paxos Trust Company"), t("dgld", "DGLD", "Digital Gold Ltd")], new Set(), ["Tether", "Paxos"]);
    expect(r.tokens.map((x) => x.symbol)).toEqual(["DGLD"]);
    expect(r.sameIssuerSkipped).toEqual(["XAUT", "PAXG"]);
  });
  it("flags a reference with fewer than three independent sources", () => {
    const r = buildReference({ family: "gold", aggregateUsd: null, others: [{ label: "A", usd: 3740 }], btcUsd: 52_000, btcXau: 13.9, btcEur: null });
    expect(r.thin).toBe(true);
    expect(r.method).toMatch(/too few independent sources/);
  });
});
