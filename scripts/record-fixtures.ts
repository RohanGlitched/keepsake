// Records real Coingecko responses into fixtures/coingecko.json by driving the app's own data functions with the
// cache switched off, so every path in the file is exactly a path the app asks for. Run: npm run record-fixtures
import fs from "node:fs";
import path from "node:path";
import { describe, it, vi } from "vitest";

vi.mock("@/lib/cache", () => ({
  cacheGet: async () => null,
  cacheSet: async () => ({ fetchedAt: Date.now() }),
  readJson: (_f: string, d: unknown) => d,
  writeJson: () => {},
  DATA_DIR: ".data",
}));

function loadEnv() {
  for (const f of [".env.local", "../.env.local"]) {
    try {
      for (const l of fs.readFileSync(path.join(process.cwd(), f), "utf8").split(/\r?\n/)) {
        const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
        if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
      }
    } catch { /* next file */ }
  }
}

describe("record fixtures", () => {
  it("captures every Coingecko path the keyless demo needs", async () => {
    loadEnv();
    process.env.CG_RECORD_FIXTURES = "1";
    delete process.env.DEMO_FIXTURES;
    const file = path.join(process.cwd(), "fixtures", "coingecko.json");
    try { fs.rmSync(file); } catch { /* none yet */ }
    const { BASKETS, allCgIds } = await import("@/lib/catalogue");
    const { getPriceBook, getChart, getCoin, getTokenInfo } = await import("@/lib/market");
    const { referenceFor, solanaDepth, holdersOf, fiatGap } = await import("@/lib/cgdata");
    const { guard } = await import("@/lib/guard");
    const { getRwa } = await import("@/lib/market");

    await getPriceBook();
    const fiats = ["usd", "inr", "ngn", "php", "gbp", "aed", "eur", "kes"];
    for (const b of BASKETS) {
      await referenceFor(b);
      if (b.rwaId) await getRwa(b.rwaId);
      for (const c of b.candidates) {
        await getCoin(c.cgId);
        await getTokenInfo(c.mint);
        await holdersOf(c.mint);
        await guard(c.mint);
        if (c.symbol !== "USDC") await solanaDepth(c.cgId, c.mint);
      }
    }
    for (const id of allCgIds()) for (const f of fiats) await getChart(id, f, 365);
    for (const id of allCgIds()) for (const f of fiats.slice(1)) await fiatGap(id, f);
    console.log(`fixtures/coingecko.json ${(fs.statSync(file).size / 1e6).toFixed(2)} MB`);
  });
});
