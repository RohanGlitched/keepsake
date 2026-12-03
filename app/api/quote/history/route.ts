import { allCgIds } from "@/lib/catalogue";
import { hourlyHistory } from "@/lib/cgdata";
import { isFiat } from "@/lib/fiat";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

// GET /api/quote/history?cg=sp500-xstock&fiat=inr&days=14
// Hourly prices (Coingecko /coins/{id}/market_chart/range, hourly for 2 to 90 days) in the recipient's currency,
// for the sealed-gift timeline. Only the tokens on Keepsake's shelf can be asked for.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const cg = u.searchParams.get("cg") || "";
  const fiat = (u.searchParams.get("fiat") || "usd").toLowerCase();
  const days = Math.min(90, Math.max(2, Number(u.searchParams.get("days")) || 14));
  if (!allCgIds().includes(cg)) return fail("Unknown token");
  if (!isFiat(fiat)) return fail("Unknown currency");
  const h = await hourlyHistory(cg, fiat, days);
  if (!h.points.length) return ok({ cg, fiat, days, points: [], granularity: h.granularity, message: "Coingecko didn't return history right now." }, { headers: { "cache-control": "no-store" } });
  return ok(
    { cg, fiat, days, granularity: h.granularity, points: h.points.map(([t, v]) => [t, Number(v.toPrecision(8))]), fetchedAt: h.fetchedAt, source: "Coingecko /coins/{id}/market_chart/range" },
    { headers: { "cache-control": "public, s-maxage=900, stale-while-revalidate=3600" } },
  );
}
