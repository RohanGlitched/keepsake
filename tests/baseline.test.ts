import { beforeEach, describe, expect, it, vi } from "vitest";
import { FIATS, NO_HISTORY, HISTORY_FIATS, CONVERTED_NOTE } from "@/lib/fiat";
import { buildSeries, tmCompute, yearOf } from "@/lib/tm";
import { selectOthers, buildReference } from "@/lib/cgmath";
import { decide, oneLine, type Facts } from "@/lib/pick";

// A fake Coingecko that behaves like the real one on the point that matters: the chart endpoints answer 400 for the 29 currencies
// in NO_HISTORY, /simple/price prices every currency. Nothing here touches the network, the disk cache or Firestore.
const D = 86_400_000;
const calls: string[] = [];
const usdAt = (i: number) => 100 + i * 0.1;
const rateOf = (c: string) => 1 + (c.charCodeAt(0) + c.charCodeAt(1) + c.charCodeAt(2)) / 10;
let tail = false;

vi.mock("@/lib/cache", () => ({ cacheGet: async () => null, cacheSet: async () => ({}), readJson: (_n: string, f: unknown) => f, writeJson: () => {}, DATA_DIR: "." }));
vi.mock("@/lib/cg", async (orig) => {
  const real = await orig<typeof import("@/lib/cg")>();
  return {
    ...real,
    cgSafe: async (p: string) => {
      calls.push(p);
      const q = new URL("http://x" + p).searchParams;
      if (p.startsWith("/simple/price")) {
        const out: Record<string, Record<string, number>> = {};
        for (const id of (q.get("ids") ?? "").split(",")) {
          const row: Record<string, number> = { usd: usdAt(365), last_updated_at: Math.floor(Date.now() / 1000) };
          for (const c of (q.get("vs_currencies") ?? "").split(",")) row[c] = c === "usd" ? usdAt(365) : usdAt(365) * rateOf(c);
          out[id] = row;
        }
        return { data: out, fetchedAt: Date.now(), stale: false };
      }
      if (p.includes("/market_chart")) {
        const c = q.get("vs_currency")!;
        if (NO_HISTORY.has(c)) return { data: null, fetchedAt: 0, stale: true, error: "bad-request" };
        const today = Math.floor(Date.now() / D) * D;
        // a chart cached a day earlier (INR here) starts one day before a fresh one: the series must still start on the same day
        const first = c === "inr" ? 366 : 365;
        const pts: [number, number][] = Array.from({ length: first + 1 }, (_, k) => {
          const ago = first - k;
          return [today - ago * D, usdAt(365 - ago) * (c === "usd" ? 1 : rateOf(c))] as [number, number];
        });
        if (tail) pts.push([today - D + 20 * 3_600_000, usdAt(364.8) * (c === "usd" ? 1 : rateOf(c)) * 1.03]); // a chart cached yesterday ends with an intraday tail
        return { data: { prices: pts }, fetchedAt: Date.now(), stale: false };
      }
      return { data: null, fetchedAt: 0, stale: true, error: "unavailable" };
    },
  };
});

beforeEach(() => { calls.length = 0; tail = false; });

describe("every currency in FIATS has a series or a labelled fallback", () => {
  it("lists 29 currencies without history and never asks Coingecko for one of them", async () => {
    expect(NO_HISTORY.size).toBe(29);
    expect(HISTORY_FIATS.length).toBe(FIATS.length - 29);
    const { getSeriesFor } = await import("@/lib/timemachine");
    for (const f of FIATS) {
      const s = await getSeriesFor("sp500-xstock", f.code, "sp");
      expect(s, f.code).not.toBeNull();
      expect(s!.times.length).toBeGreaterThan(300);
      expect(s!.givenOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (NO_HISTORY.has(f.code)) {
        expect(s!.converted?.note, f.code).toBe(CONVERTED_NOTE);
        // the converted line is the dollar line at today's rate: both currencies move together
        const y = yearOf(s!)!;
        expect(y.pctLocal).toBeCloseTo(y.pctUsd, 6);
        expect(tmCompute(s!, 0, 1000, f.code).gap).toBeNull(); // no currency-gap sentence from a flat rate
      } else {
        expect(s!.converted, f.code).toBeUndefined();
      }
    }
    const bad = calls.filter((c) => c.includes("/market_chart") && NO_HISTORY.has(new URL("http://x" + c).searchParams.get("vs_currency")!));
    expect(bad).toEqual([]);
  });

  it("gives the same year figure from the landing line, the time machine series and the currency gap", async () => {
    const { line, pctOf } = await import("@/lib/landing");
    const { getTmSeries } = await import("@/lib/timemachine");
    const { fiatGap } = await import("@/lib/cgdata");
    for (const cur of ["inr", "kes", "usd"]) {
      const l = await line("sp500-xstock", cur);
      const s = (await getTmSeries("sp", cur))!;
      const g = await fiatGap("sp500-xstock", cur);
      const y = yearOf(s)!;
      expect(pctOf(l)).toBeCloseTo(y.pctLocal, 9);
      expect(g.yearPctFiat).toBeCloseTo(y.pctLocal, 9);
      expect(g.yearPctUsd).toBeCloseTo(y.pctUsd, 9);
      expect(g.givenOn).toBe(s.givenOn);
      expect(l.givenOn).toBe(s.givenOn);
    }
  });

  it("answers the hourly history for a currency without history from the dollar hours, labelled", async () => {
    const { hourlyHistory } = await import("@/lib/cgdata");
    const h = await hourlyHistory("sp500-xstock", "kes", 14);
    expect(h.converted?.note).toBe(CONVERTED_NOTE);
    expect(calls.some((c) => /vs_currency=kes/.test(c))).toBe(false);
  });
});

describe("one moment per page", () => {
  it("ends every series on the live price-book point, and starts every currency on the same day", async () => {
    const { getSeriesFor } = await import("@/lib/timemachine");
    const { getPriceBook, priceIn } = await import("@/lib/market");
    const book = await getPriceBook();
    const days = new Set<string>();
    for (const cur of ["usd", "inr", "ngn", "kes", "cop", "eur"]) {
      const s = (await getSeriesFor("sp500-xstock", cur, "sp"))!;
      const y = yearOf(s)!;
      expect(y.nowLocal).toBe(priceIn(book, "sp500-xstock", cur));
      expect(y.nowUsd).toBe(priceIn(book, "sp500-xstock", "usd"));
      days.add(s.givenOn);
    }
    expect([...days]).toHaveLength(1);
  });
  it("a converted currency tells no currency story: no gap sentence and no exchange-rate move", async () => {
    const { getSeriesFor } = await import("@/lib/timemachine");
    const s = (await getSeriesFor("sp500-xstock", "cop", "sp"))!;
    expect(s.converted?.copy).toBe("No local price history: shown as the dollar change at today's rate");
    expect(yearOf(s)!.fxMove).toBeNull();
    expect(tmCompute(s, 0, 1000, "peso").gap).toBeNull();
    const { fiatGap } = await import("@/lib/cgdata");
    const g = await fiatGap("sp500-xstock", "cop");
    expect(g.sentence).toBeNull();
    expect(g.fxMovePct).toBeNull();
    expect(g.converted).toBeTruthy();
  });
  it("a thin reference measures its margin against the registry price and never claims a discount inside it", () => {
    const r = buildReference({ family: "gold", aggregateUsd: 3653.75, others: [], btcUsd: 51_532.6, btcXau: 14.0395, btcEur: null });
    expect(r.thin).toBe(true);
    expect(r.spreadPct).toBeCloseTo(Math.abs(3653.75 / (51_532.6 / 14.0395) - 1) * 100, 6);
    const f = (cg: number): Facts => ({
      symbol: "PAXG", name: "PAXG", cgId: "pax-gold", mint: "m", issuer: "Paxos", decimals: 6, program: "token", vetted: true, termsPublished: true, eligible: true, paused: false,
      identity: { cgMintMatch: true, decimalsMatch: true, gtVerified: true, listedByRwa: true }, cgUsd: cg, fillUsd: cg, impactPct: 0.1, route: "x", hops: 1, depthUsd: 50_000, depthVenues: 3, poolsUsd: 50_000, holders: 1, multiplier: 1,
    });
    const d = decide([f(3657)], r.refUsd, { amountUsd: 25, spreadPct: r.spreadPct, refThin: true });
    expect(oneLine(d, 25, "gold")).toMatch(/in line with the reference price/);
    expect(oneLine(d, 25, "gold")).not.toMatch(/under|discount$/);
    const far = decide([f(3600)], r.refUsd, { amountUsd: 25, spreadPct: r.spreadPct, refThin: true });
    expect(oneLine(far, 25, "gold")).toMatch(/not a discount or a premium/);
  });
});

describe("buildSeries with an intraday tail", () => {
  const t0 = Date.UTC(2025, 11, 4);
  const mk = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => [t0 + i * D, f(i)] as [number, number]);
  it("picks the first point of each UTC day on both series, so yesterday's dollar number is not an afternoon price", () => {
    const n = 12; // days 0..11, "today" is day 12
    const usd = mk(n, (i) => 100 + i), inr = mk(n, (i) => (100 + i) * 93);
    // the chart was cached on day 11: both series end with a tail point at 18:00 UTC of day 11, 3% off the day's opening
    usd.push([t0 + 11 * D + 18 * 3_600_000, (100 + 11) * 1.03]);
    inr.push([t0 + 11 * D + 18 * 3_600_000, (100 + 11) * 93 * 1.03]);
    const now = { t: t0 + 12 * D + 3_600_000, local: 113 * 93, usd: 113 };
    const s = buildSeries("btc", "inr", inr, usd, now, 0, false);
    const k = s.times.length - 2; // the last whole day
    expect(s.usd[k]).toBeCloseTo(111, 9);
    expect(s.local[k]).toBeCloseTo(111 * 93, 6);
    expect(s.local[k] / s.usd[k]).toBeCloseTo(93, 9);
    expect(s.rateOk).toBe(true);
    expect(tmCompute(s, 0, 1000, "rupee").gap).not.toBeNull(); // the currency sentence is back
  });
  it("drops a day that only has an intraday tail, on both series", () => {
    const usd = mk(6, (i) => 100 + i), inr = mk(6, (i) => (100 + i) * 93);
    usd.splice(3, 1); inr.splice(3, 1); // no 00:00 point for day 3
    usd.push([t0 + 3 * D + 15 * 3_600_000, 150]); inr.push([t0 + 3 * D + 15 * 3_600_000, 150 * 93]);
    usd.sort((a, b) => a[0] - b[0]); inr.sort((a, b) => a[0] - b[0]);
    const s = buildSeries("gold", "inr", inr, usd, { t: t0 + 6 * D + 1000, local: 106 * 93, usd: 106 }, 0, false);
    expect(s.times.some((t) => Math.floor((t - t0) / D) === 3 && t !== s.times[s.times.length - 1])).toBe(false);
    expect(s.usd.every((v, i) => Math.abs(s.local[i] / v - 93) < 1e-6)).toBe(true);
  });
  it("end to end through the fake Coingecko: a cached chart with a tail keeps the dollar figure honest", async () => {
    tail = true;
    const { getSeriesFor } = await import("@/lib/timemachine");
    const s = (await getSeriesFor("coinbase-wrapped-btc", "inr", "btc"))!;
    const k = s.times.length - 2;
    expect(s.local[k] / s.usd[k]).toBeCloseTo(rateOf("inr"), 6);
    expect(s.rateOk).toBe(true);
  });
});

describe("gold reference: filter, then cap, then require three liquid sources", () => {
  const junk = Array.from({ length: 6 }, (_, i) => ({ id: `kau${i}`, label: `PERGRAM${i}`, usd: 120 + i, volUsd: 9_000_000 }));
  const good = [
    { id: "a", label: "A", usd: 3733, volUsd: 400_000 }, { id: "b", label: "B", usd: 3734, volUsd: 300_000 },
    { id: "c", label: "C", usd: 3704, volUsd: 50_000 }, { id: "thin", label: "THIN", usd: 3735, volUsd: 40 },
  ];
  it("lets per-gram junk and illiquid tokens fall out before the cap, so useful rows are not cut", () => {
    const out = selectOthers([...junk, ...good], 3737.8);
    expect(out.map((o) => o.id)).toEqual(["a", "b", "c"]);
  });
  it("is thin with fewer than three liquid market sources besides spot", () => {
    const two = buildReference({ family: "gold", aggregateUsd: null, others: [{ label: "A", usd: 3733 }, { label: "B", usd: 3734 }], btcUsd: 52_000, btcXau: 13.9, btcEur: null });
    expect(two.thin).toBe(true);
    const three = buildReference({ family: "gold", aggregateUsd: null, others: [{ label: "A", usd: 3733 }, { label: "B", usd: 3734 }, { label: "C", usd: 3704 }], btcUsd: 52_000, btcXau: 13.9, btcEur: null });
    expect(three.thin).toBe(false);
  });
  const facts = (symbol: string, fill: number, cg: number): Facts => ({
    symbol, name: symbol, cgId: symbol, mint: symbol, issuer: "x", decimals: 6, program: "token", vetted: true, termsPublished: true, eligible: true, paused: false,
    identity: { cgMintMatch: true, decimalsMatch: true, gtVerified: true, listedByRwa: true }, cgUsd: cg, fillUsd: fill, impactPct: 0.1, route: "x", hops: 1,
    depthUsd: 50_000, depthVenues: 3, poolsUsd: 50_000, holders: 10, multiplier: 1,
  });
  it("says 'in line with the reference sources' when the cost is inside the spread, and shows each candidate's own price offset", () => {
    const d = decide([facts("XAUt0", 3717, 3715)], 3733.7, { amountUsd: 25, spreadPct: 0.9 });
    const line = oneLine(d, 25, "gold");
    expect(line).toMatch(/in line with the reference sources/);
    expect(line).not.toMatch(/% under/);
    expect(d.rows[0].cgVsRefPct).toBeCloseTo((3715 / 3733.7 - 1) * 100, 6);
    // outside the spread it is still a real number
    const far = decide([facts("XAUt0", 3600, 3600)], 3733.7, { amountUsd: 25, spreadPct: 0.2 });
    expect(oneLine(far, 25, "gold")).toMatch(/% under the reference price/);
  });
});

describe("guard says why when Coingecko did not answer", () => {
  it("never calls a real token unknown because the call failed", async () => {
    vi.stubEnv("SOLANA_RPC_MAINNET_FALLBACK", "http://127.0.0.1:9");
    vi.doMock("@/lib/rpc", async (orig) => {
      const real = await orig<typeof import("@/lib/rpc")>();
      return { ...real, mainnetConn: () => ({ getParsedAccountInfo: async () => { throw new Error("rpc down"); } }) };
    });
    const { guard } = await import("@/lib/guard");
    const v = await guard("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
    expect(v.checked).toBe(false);
    expect(v.headline).toMatch(/^Not checked/);
    expect(v.headline).not.toMatch(/Not a known token/);
  });
});

describe("old receipts are labelled retired", () => {
  it("marks a receipt written under another rule, and not one under the current rule", async () => {
    const { receiptRuleStatus, RULE_RETIRED_ON } = await import("@/lib/choose");
    const { RULE } = await import("@/lib/pick");
    expect(receiptRuleStatus({ v: 2, rule: RULE }).rule).toBe("current");
    const old = receiptRuleStatus({ v: 2, rule: "Candidates come from Coingecko's RWA registry for the asset ... 50 times the gift" });
    expect(old).toMatchObject({ rule: "retired", retiredOn: RULE_RETIRED_ON });
    expect(receiptRuleStatus({ v: 1, rule: RULE }).rule).toBe("retired");
  });
});
