import { choose } from "@/lib/choose";
import { basketById, PRACTICE } from "@/lib/catalogue";
import { basketFor } from "@/lib/eligibility";
import { countryName } from "@/lib/fiat";
import { getPriceBook, priceIn } from "@/lib/market";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

// GET /api/quote?basket=sp500&usd=25&country=PH&fiat=php
// The live pick + receipt line, what the sender pays, and what the recipient will see.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const b = basketById(u.searchParams.get("basket") || "");
  const usd = Number(u.searchParams.get("usd"));
  const country = (u.searchParams.get("country") || "IN").toUpperCase().slice(0, 2);
  const fiat = (u.searchParams.get("fiat") || "usd").toLowerCase();
  const rfiat = (u.searchParams.get("rfiat") || fiat).toLowerCase();
  if (!b) return fail("Unknown basket");
  if (!Number.isFinite(usd) || usd < 5 || usd > 100) return fail("Gifts are $5 to $100 during the beta.");
  const el = basketFor(b, country, countryName(country));
  const effective = el.swapTo ? basketById(el.swapTo)! : b;
  const [pick, book] = await Promise.all([choose(effective.id, usd, country), getPriceBook()]);
  const chosen = pick?.receipt.rows.find((r) => r.symbol === pick.receipt.chosen) ?? null;
  const practice = PRACTICE[effective.id] ?? null;
  const mirror = practice?.mirrors ?? chosen?.cgId ?? null;
  const pUsd = mirror ? priceIn(book, mirror, "usd") : null;
  const fx = (code: string) => {
    const a = priceIn(book, "usd-coin", code);
    const d = priceIn(book, "usd-coin", "usd");
    return a && d ? a / d : null;
  };
  const fee = Math.max(0.25, usd * 0.01);
  return ok({
    basket: effective.id,
    requested: b.id,
    eligibility: el,
    chosen: pick?.receipt.chosen ?? null,
    line: pick?.receipt.line ?? null,
    receiptHash: pick?.hash ?? null,
    tokenAmount: chosen?.fillUsd ? usd / chosen.fillUsd : null,
    practice: practice ? { available: true, symbol: practice.symbol, mirrors: practice.mirrors, priceUsd: pUsd } : { available: false },
    fees: { feeUsd: fee, postageUsd: 0.25, totalUsd: usd + fee + 0.25 },
    senderFiat: { code: fiat, rate: fx(fiat) },
    recipientFiat: { code: rfiat, rate: fx(rfiat), amount: fx(rfiat) ? usd * fx(rfiat)! : null },
    fetchedAt: book.fetchedAt,
  }, { headers: { "cache-control": "public, s-maxage=30, stale-while-revalidate=120" } });
}
