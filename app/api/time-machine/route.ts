import { NextResponse } from "next/server";
import { isFiat } from "@/lib/fiat";
import { getTmSeries } from "@/lib/timemachine";
import { tmAsset } from "@/lib/tm";

// A year of daily prices for one asset in one currency and in dollars. Cached at the edge for five minutes.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const asset = u.searchParams.get("asset") ?? "";
  const cur = (u.searchParams.get("cur") ?? "").toLowerCase();
  if (!tmAsset(asset) || !isFiat(cur)) return NextResponse.json({ error: "Unknown asset or currency." }, { status: 400 });
  const s = await getTmSeries(asset, cur).catch(() => null);
  if (!s) return NextResponse.json({ error: "Prices are unavailable right now. Try again in a minute." }, { status: 503 });
  return NextResponse.json(s, { headers: { "cache-control": "public, s-maxage=300, stale-while-revalidate=600" } });
}
