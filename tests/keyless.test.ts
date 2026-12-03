import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The judge path: no API key, no env file. DEMO_FIXTURES=1 answers every Coingecko call from fixtures/coingecko.json,
// a set of real recorded responses. These tests would fail on a machine with no key and no fixtures.
const saved = { key: process.env.COINGECKO_API_KEY, flag: process.env.DEMO_FIXTURES };
beforeAll(() => {
  delete process.env.COINGECKO_API_KEY;
  process.env.DEMO_FIXTURES = "1";
});
afterAll(() => {
  if (saved.key) process.env.COINGECKO_API_KEY = saved.key;
  if (saved.flag === undefined) delete process.env.DEMO_FIXTURES;
  else process.env.DEMO_FIXTURES = saved.flag;
});

describe("keyless demo mode (DEMO_FIXTURES=1, no COINGECKO_API_KEY)", () => {
  it("prices the catalogue in many currencies from recorded responses", async () => {
    const { getPriceBook, priceIn } = await import("@/lib/market");
    const book = await getPriceBook();
    expect(book.fetchedAt).toBeGreaterThan(0);
    expect(priceIn(book, "sp500-xstock", "usd")).toBeGreaterThan(100);
    expect(priceIn(book, "sp500-xstock", "inr")).toBeGreaterThan(priceIn(book, "sp500-xstock", "usd")!);
    expect(priceIn(book, "bitcoin", "ngn")).toBeGreaterThan(1e6);
  });

  it("serves a year of history, and cuts a date range from it", async () => {
    const { getChart, getRange } = await import("@/lib/market");
    const year = await getChart("sp500-xstock", "inr", 365);
    expect(year.points.length).toBeGreaterThan(300);
    const since = await getRange("sp500-xstock", "inr", Math.floor(Date.now() / 1000) - 30 * 86400);
    expect(since.points.length).toBeGreaterThan(10);
    expect(since.points.length).toBeLessThan(year.points.length);
  });

  it("builds a reference price from non-candidate sources, with the registry price as a cross-check only", async () => {
    const { referenceFor } = await import("@/lib/cgdata");
    const { basketById } = await import("@/lib/catalogue");
    const r = await referenceFor(basketById("sp500")!);
    expect(r.refUsd).toBeGreaterThan(100);
    expect(r.sources.length).toBeGreaterThanOrEqual(3);
    expect(r.sources.some((s) => s.kind === "aggregate")).toBe(false);
    expect(r.crossCheck?.kind).toBe("aggregate");
    const usd = await referenceFor(basketById("dollars")!);
    expect(usd.singleSource).toBe(true);
  });

  it("measures Solana depth from the token's own pools and reads who holds it", async () => {
    const { solanaDepth, holdersOf } = await import("@/lib/cgdata");
    const { basketById } = await import("@/lib/catalogue");
    const spyx = basketById("sp500")!.candidates.find((c) => c.symbol === "SPYx")!;
    const d = await solanaDepth(spyx.cgId, spyx.mint);
    // own Solana pools only: a regression that counts exchange venues or quote-side pairs shows up as a different number
    expect(d.depthUsd).toBeGreaterThan(40_000);
    expect(d.depthUsd).toBeLessThan(120_000);
    expect(d.venues).toBeGreaterThan(0);
    const h = await holdersOf(spyx.mint);
    expect(h.count).toBeGreaterThan(0);
  });

  it("reports the key as present so the app does not switch to key-missing", async () => {
    const { cgKeyPresent } = await import("@/lib/choose");
    expect(cgKeyPresent()).toBe(true);
  });

  it("fails honestly for a path the fixtures don't cover", async () => {
    const { cg } = await import("@/lib/cg");
    await expect(cg("/coins/not-a-real-coin?x=1", 60)).rejects.toThrow(/fixtures/);
  });
});
