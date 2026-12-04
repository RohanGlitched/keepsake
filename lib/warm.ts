import "server-only";
import { chooseDetailed, cgKeyPresent } from "./choose";
import { getPriceBook } from "./market";
import { getSeriesFor } from "./timemachine";
import { TM_ASSETS } from "./tm";

/** Top baskets and the two countries most visitors come from, so the first real visitor hits a warm, shared cache. */
const HOT: [string, string][] = [["sp500", "IN"], ["gold", "IN"], ["bitcoin", "IN"], ["dollars", "IN"], ["sp500", "US"], ["gold", "US"], ["nvidia", "IN"]];

/** Called by the keeper after its chores. Costs no extra Coingecko calls beyond what a visitor would trigger once per cache window. */
export async function prewarm(): Promise<{ warmed: number; failed: number; baselines: number }> {
  if (!cgKeyPresent()) return { warmed: 0, failed: 0, baselines: 0 };
  await getPriceBook().catch(() => null);
  // The shared year baselines (lib/timemachine.ts) for the four assets in the five currencies most visitors use. The charts
  // are cached for a day, so this is about 25 chart calls a day in total and cache reads in between: cheap.
  const BASE_FIATS = ["usd", "inr", "aed", "gbp", "ngn"];
  const base = await Promise.all(TM_ASSETS.flatMap((a) => BASE_FIATS.map((f) => getSeriesFor(a.cg, f, a.id).catch(() => null))));
  const baselines = base.filter(Boolean).length;
  let warmed = 0, failed = 0;
  for (const [basket, country] of HOT) {
    const r = await chooseDetailed(basket, 25, country).catch(() => null);
    if (r && "receipt" in r) warmed++;
    else failed++;
  }
  return { warmed, failed, baselines };
}
