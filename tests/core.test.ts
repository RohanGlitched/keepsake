import { describe, expect, it } from "vitest";
import { effectiveMultiplier, rawToUi, uiToRaw } from "@/lib/amount";
import { decide, oneLine, type Facts } from "@/lib/pick";
import { lttb, growth, median } from "@/lib/market";
import { FIATS, formatFiat } from "@/lib/fiat";
import { basketFor, candidateAllowed } from "@/lib/eligibility";
import { BASKETS, basketById } from "@/lib/catalogue";

describe("scaled UI amount", () => {
  // SPYx on Dec 2 2026: multiplier 1.00573 moved to 1.00747 at 1793454300 (Oct 31 2026)
  const cfg = { multiplier: 1.0057321559499792, newMultiplier: 1.007474126658766, newMultiplierEffectiveTimestamp: 1793454300 };
  it("uses the old multiplier before the effective time and the new one after", () => {
    expect(effectiveMultiplier(cfg, 1793454299)).toBeCloseTo(1.00573, 5);
    expect(effectiveMultiplier(cfg, 1793454300)).toBeCloseTo(1.00747, 5);
    expect(effectiveMultiplier(null)).toBe(1);
  });
  it("converts raw to UI and back without inventing tokens", () => {
    const raw = 13_565_000n; // 0.13565 SPYx raw at 8 decimals
    const ui = rawToUi(raw, 8, 1.007474126658766);
    expect(ui).toBeCloseTo(0.136664, 5);
    const back = uiToRaw(ui, 8, 1.007474126658766);
    expect(back <= raw && raw - back < 2n).toBe(true);
  });
  it("reproduces the spike's effective price for SPYx", () => {
    // $100 bought 0.13565... SPYx raw per the Dec 2 quote; effective price ≈ $737.16 vs $738.44 with the stale multiplier
    const outRaw = 13_464_920n;
    const pEff = 100 / rawToUi(outRaw, 8, 1.007474126658766);
    const pStale = 100 / rawToUi(outRaw, 8, 1.0057321559499792);
    expect(pStale - pEff).toBeGreaterThan(1);
  });
});

const base = (o: Partial<Facts>): Facts => ({
  symbol: "A", name: "A", cgId: "a", mint: "m", issuer: "i", decimals: 8, program: "token-2022", termsPublished: true, eligible: true, paused: false,
  identity: { cgMintMatch: true, decimalsMatch: true, gtVerified: true, listedByRwa: true },
  cgUsd: 100, fillUsd: 100, impactPct: 0, route: "x", hops: 1, poolsUsd: 1_000_000, holders: 1000, multiplier: 1, ...o,
});

describe("issuer choice", () => {
  it("picks the cheapest eligible token and explains shallow pools", () => {
    const d = decide(
      [
        base({ symbol: "NVDAx", fillUsd: 153.56, poolsUsd: 5_230_000 }),
        base({ symbol: "NVDAon", mint: "n2", fillUsd: 341.07, poolsUsd: 11_000 }),
      ],
      153.77,
    );
    expect(d.chosen?.symbol).toBe("NVDAx");
    expect(d.rows.find((r) => r.symbol === "NVDAon")?.excluded).toMatch(/pools/);
    const line = oneLine(d, 100, "NVIDIA");
    expect(line).toMatch(/We chose NVDAx/);
    expect(line).toMatch(/2\.2× the price/);
  });
  it("breaks ties within 0.05% on pool depth", () => {
    const d = decide([base({ symbol: "A", fillUsd: 100.0, poolsUsd: 200_000 }), base({ symbol: "B", mint: "b", fillUsd: 100.03, poolsUsd: 4_000_000 })], 100);
    expect(d.chosen?.symbol).toBe("B");
  });
  it("never picks an issuer without published terms, a paused mint, or one the recipient can't hold", () => {
    const d = decide(
      [base({ symbol: "SPY", fillUsd: 99.9, termsPublished: false }), base({ symbol: "P", mint: "p", paused: true }), base({ symbol: "E", mint: "e", eligible: false }), base({ symbol: "OK", mint: "ok", fillUsd: 100.1 })],
      100,
    );
    expect(d.chosen?.symbol).toBe("OK");
    expect(d.rows.filter((r) => r.excluded).length).toBe(3);
  });
  it("returns nothing when no token passes", () => {
    const d = decide([base({ fillUsd: 110 })], 100);
    expect(d.chosen).toBeNull();
    expect(oneLine(d, 25, "gold")).toMatch(/paused/);
  });
});

describe("series helpers", () => {
  it("downsamples to the requested count and keeps the ends", () => {
    const s: [number, number][] = Array.from({ length: 366 }, (_, i) => [i, Math.sin(i / 20) + i / 100]);
    const d = lttb(s, 120);
    expect(d.length).toBe(120);
    expect(d[0]).toEqual(s[0]);
    expect(d[119]).toEqual(s[365]);
  });
  it("computes growth and medians", () => {
    expect(growth([[0, 100], [1, 112.2]])?.pct).toBeCloseTo(12.2, 5);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

describe("fiat and eligibility", () => {
  it("lists the currencies the price call really returns", () => {
    expect(FIATS.length).toBe(73);
    expect(formatFiat(68657.4, "inr")).toBe("₹68,657");
    expect(formatFiat(1599.5, "php")).toBe("₱1,600");
    expect(formatFiat(25, "usd")).toBe("$25.00");
  });
  it("turns stock gifts into gold where stocks aren't offered", () => {
    const sp = basketById("sp500")!;
    expect(basketFor(sp, "GB", "the United Kingdom", "Maya").swapTo).toBe("gold");
    expect(basketFor(sp, "IN", "India").ok).toBe(true);
    expect(basketFor(sp, "IR", "Iran").ok).toBe(false);
    const gold = basketById("gold")!;
    expect(candidateAllowed(gold.candidates[0], "US")).toBe(false); // XAUt0
    expect(candidateAllowed(gold.candidates[1], "US")).toBe(true); // PAXG
    expect(BASKETS.length).toBe(8);
  });
});
