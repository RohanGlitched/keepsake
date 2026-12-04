import { chooseDetailed } from "@/lib/choose";
import { basketById, PRACTICE } from "@/lib/catalogue";
import { basketFor } from "@/lib/eligibility";
import { countryName, isCountry, isFiat } from "@/lib/fiat";
import { getPriceBook, priceIn } from "@/lib/market";
import { cashOutCost, fiatGap, holdersOf, solanaDepth } from "@/lib/cgdata";
import { fail, ipKey, ok } from "@/lib/api";
import { paced } from "@/lib/solana/relayer";

export const dynamic = "force-dynamic";

// GET /api/quote?basket=sp500&usd=25&country=PH&rfiat=php[&fiat=usd][&cashout=100]
//   (`amount` works as an alias of `usd`)
// The live pick and receipt, what the sender pays, what the recipient will see in their own currency,
// the currency gap, who else holds the token, and what cashing out would cost. Every fiat number comes
// from the chosen token's own /simple/price row: no USDC-implied exchange rate anywhere.
//
// status: "ok" | "no-token" (nothing passes the checks) | "blocked" (recipient's country) |
//         "key-missing" (COINGECKO_API_KEY is not set) | "data-unavailable" (Coingecko didn't answer)
export async function GET(req: Request) {
  const u = new URL(req.url);
  const b = basketById(u.searchParams.get("basket") || "");
  // Whole dollars only: every distinct amount writes a receipt, so a script walking $25.00, $25.01 ... would fill the store.
  const usd = Math.round(Number(u.searchParams.get("usd") ?? u.searchParams.get("amount")));
  const country = (u.searchParams.get("country") || "IN").toUpperCase().slice(0, 2);
  const fiat = (u.searchParams.get("fiat") || "usd").toLowerCase();
  const rfiat = (u.searchParams.get("rfiat") || fiat).toLowerCase();
  if (!b) return fail("Unknown basket");
  if (!isCountry(country)) return fail("Unknown country code");
  if (!isFiat(fiat) || !isFiat(rfiat)) return fail("Unknown currency");
  if (!Number.isFinite(usd) || usd < 5 || usd > 100) return fail("Gifts are $5 to $100 during the beta.");
  if (!(await paced(`quote:${await ipKey()}`, 90, 10 * 60_000))) return fail("Too many quotes from here. Wait a minute and try again.", 429);
  const cashUsd = Math.min(10_000, Math.max(1, Number(u.searchParams.get("cashout")) || usd));
  const el = basketFor(b, country, countryName(country));
  const fee = Math.max(0.25, usd * 0.01);
  const fees = { feeUsd: fee, postageUsd: 0.25, totalUsd: usd + fee + 0.25 };
  const effective = el.swapTo ? basketById(el.swapTo)! : b;
  const base = { basket: effective.id, requested: b.id, eligibility: el, fees, attribution: { coingecko: "https://www.coingecko.com/en/api", geckoterminal: "https://www.geckoterminal.com" } };
  const noStore = { headers: { "cache-control": "no-store" } };

  if (!el.ok && !el.swapTo) return ok({ ...base, status: "blocked", message: el.reason ?? "Gifts can't go to this country." }, noStore);

  const outcome = await chooseDetailed(effective.id, usd, country, { shared: true });
  if (!outcome) return fail("Unknown basket");
  if (!("receipt" in outcome)) return ok({ ...base, status: outcome.status, message: outcome.message }, noStore);

  const { receipt, hash } = outcome;
  const book = await getPriceBook();
  const chosen = receipt.rows.find((r) => r.symbol === receipt.chosen) ?? null;
  const practice = PRACTICE[effective.id] ?? null;
  // The value shown is the value of the token that was chosen, not of its practice stand-in.
  const priced = chosen?.cgId ?? practice?.mirrors ?? null;
  const tokenAmount = chosen?.fillUsd ? usd / chosen.fillUsd : null;
  const pUsd = priced ? priceIn(book, priced, "usd") : null;
  const row = (code: string) => (priced ? priceIn(book, priced, code) : null);
  const perUsd = (code: string) => {
    const f = row(code);
    return f != null && pUsd ? f / pUsd : null;
  };
  const rPrice = row(rfiat);

  const [gap, holders, depth, cash] = await Promise.all([
    priced ? fiatGap(priced, rfiat).catch(() => null) : null,
    chosen ? holdersOf(chosen.mint).catch(() => null) : null,
    chosen && chosen.depthVenues != null ? solanaDepth(chosen.cgId, chosen.mint).catch(() => null) : null,
    chosen ? cashOutCost(chosen.mint, chosen.decimals, chosen.multiplier, chosen.cgUsd, cashUsd).catch(() => null) : null,
  ]);

  return ok({
    ...base,
    status: outcome.status,
    message: outcome.status === "no-token" ? receipt.line : null,
    chosen: receipt.chosen,
    chosenMint: chosen?.mint ?? null,
    pricedAs: priced,
    line: receipt.line,
    receiptHash: hash,
    receiptUrl: `/r/${hash}`,
    tokenAmount,
    reference: { usd: receipt.refUsd, sources: receipt.refSources.length, thin: receipt.refThin ?? false, method: receipt.refMethod ?? null },
    depth: chosen ? { usd2pct: chosen.depthUsd, venues: chosen.depthVenues, floorUsd: receipt.depthFloorUsd ?? null } : null,
    practice: practice ? { available: true, symbol: practice.symbol, mirrors: practice.mirrors, priceUsd: pUsd } : { available: false },
    senderFiat: { code: fiat, perUsd: perUsd(fiat), source: priced },
    recipientFiat: {
      code: rfiat,
      perUsd: perUsd(rfiat),
      tokenPrice: rPrice,
      amount: tokenAmount != null && rPrice != null ? tokenAmount * rPrice : null,
      source: priced ? `Coingecko /simple/price ${priced}` : null,
    },
    // gap.givenOn / gap.capturedAt: the shared baseline's date and capture time ("given on <date>"); gap.converted: set for a currency with no Coingecko history.
    gap,
    heldBy: holders ? { count: holders.count, top10Pct: holders.top10Pct } : null,
    cashOut: cash
      ? { usd: cash.usd, receiveUsd: cash.receiveUsd, costPct: cash.costPct, impactPct: cash.impactPct, route: cash.route, depthUsd2pct: depth?.depthUsd ?? chosen?.depthUsd ?? null, source: "Jupiter sell quote (read only) and Coingecko ticker depth" }
      : null,
    fetchedAt: book.fetchedAt,
  }, { headers: { "cache-control": "public, s-maxage=60, stale-while-revalidate=300" } });
}
