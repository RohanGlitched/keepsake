import { allCgIds } from "@/lib/catalogue";
import { hourlyHistory } from "@/lib/cgdata";
import { isFiat } from "@/lib/fiat";
import { fail, ok } from "@/lib/api";
import { getPriceBook, priceIn } from "@/lib/market";

/** Only these windows are served, so the public endpoint can cost at most four Coingecko calls per token and currency per hour. */
const DAYS = [7, 14, 30, 90];

export const dynamic = "force-dynamic";

// GET /api/quote/history?cg=sp500-xstock&fiat=inr&days=14
// Hourly prices (Coingecko /coins/{id}/market_chart/range, hourly for 2 to 90 days) in the recipient's currency,
// for the sealed-gift timeline. Only the tokens on Keepsake's shelf can be asked for.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const cg = u.searchParams.get("cg") || "";
  const fiat = (u.searchParams.get("fiat") || "usd").toLowerCase();
  const days = Number(u.searchParams.get("days") ?? 14);
  if (!DAYS.includes(days)) return fail("days must be 7, 14, 30 or 90");
  if (!allCgIds().includes(cg)) return fail("Unknown token");
  if (!isFiat(fiat)) return fail("Unknown currency");
  const h = await hourlyHistory(cg, fiat, days);
  if (!h.points.length) return ok({ cg, fiat, days, points: [], granularity: h.granularity, message: "Coingecko didn't return history right now." }, { headers: { "cache-control": "no-store" } });
  // rateOk: the newest point agrees with the live price in this currency to within 2%, so the line and the headline number match.
  const live = priceIn(await getPriceBook(), cg, fiat);
  const last = h.points[h.points.length - 1][1];
  const rateOk = live != null && Math.abs(last / live - 1) * 100 <= 2;
  return ok(
    { cg, fiat, days, rateOk, granularity: h.granularity, points: h.points.map(([t, v]) => [t, Number(v.toPrecision(8))]), fetchedAt: h.fetchedAt, source: "Coingecko /coins/{id}/market_chart/range" },
    { headers: { "cache-control": "public, s-maxage=900, stale-while-revalidate=3600" } },
  );
}
