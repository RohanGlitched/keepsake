import "server-only";
import { cacheGet, cacheSet } from "./cache";
import { USDC_MINT } from "./catalogue";

// Jupiter quotes (mainnet, read only). GET /swap/v1/quote never builds or sends a transaction.
const JUP = "https://lite-api.jup.ag/swap/v1";

export type JupQuote = {
  inAmount: string; outAmount: string; priceImpactPct: string;
  routePlan: { swapInfo: { label: string; ammKey: string } }[];
};
export type QuoteResult = { outRaw: bigint; impactPct: number; route: string; hops: number; fetchedAt: number } | null;

export async function quoteUsdcTo(mint: string, usd: number): Promise<QuoteResult> {
  if (mint === USDC_MINT) return { outRaw: BigInt(Math.round(usd * 1e6)), impactPct: 0, route: "no swap", hops: 0, fetchedAt: Date.now() };
  const amount = Math.round(usd * 1e6);
  const key = `${mint}:${amount}`;
  const hit = cacheGet<JupQuote>("jup", key);
  let q = hit && Date.now() - hit.fetchedAt < 60_000 ? hit.data : null;
  let fetchedAt = hit?.fetchedAt ?? 0;
  if (!q) {
    try {
      const res = await fetch(`${JUP}/quote?inputMint=${USDC_MINT}&outputMint=${mint}&amount=${amount}&slippageBps=50&swapMode=ExactIn`, {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        q = (await res.json()) as JupQuote;
        fetchedAt = cacheSet("jup", key, q).fetchedAt;
      }
    } catch {
      /* fall through to stale */
    }
    if (!q && hit) q = hit.data;
  }
  if (!q || !q.outAmount) return null;
  const labels = q.routePlan.map((r) => r.swapInfo.label);
  return {
    outRaw: BigInt(q.outAmount),
    impactPct: Number(q.priceImpactPct) * 100,
    route: Array.from(new Set(labels)).join(" + "),
    hops: q.routePlan.length,
    fetchedAt,
  };
}
