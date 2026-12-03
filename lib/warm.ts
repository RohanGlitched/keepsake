import "server-only";
import { chooseDetailed, cgKeyPresent } from "./choose";
import { getPriceBook } from "./market";

/** Top baskets and the two countries most visitors come from, so the first real visitor hits a warm, shared cache. */
const HOT: [string, string][] = [["sp500", "IN"], ["gold", "IN"], ["bitcoin", "IN"], ["dollars", "IN"], ["sp500", "US"], ["gold", "US"], ["nvidia", "IN"]];

/** Called by the keeper after its chores. Costs no extra Coingecko calls beyond what a visitor would trigger once per cache window. */
export async function prewarm(): Promise<{ warmed: number; failed: number }> {
  if (!cgKeyPresent()) return { warmed: 0, failed: 0 };
  await getPriceBook().catch(() => null);
  let warmed = 0, failed = 0;
  for (const [basket, country] of HOT) {
    const r = await chooseDetailed(basket, 25, country).catch(() => null);
    if (r && "receipt" in r) warmed++;
    else failed++;
  }
  return { warmed, failed };
}
