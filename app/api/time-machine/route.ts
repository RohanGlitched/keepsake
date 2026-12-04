import { NextResponse } from "next/server";
import { CONVERTED_NOTE, hasHistory, isFiat } from "@/lib/fiat";
import { getTmSeries } from "@/lib/timemachine";
import { tmAsset, yearOf } from "@/lib/tm";
import { ipKey } from "@/lib/api";
import { paced } from "@/lib/solana/relayer";

// A year of daily prices for one asset in one currency and in dollars: the shared baseline (lib/timemachine.ts), the same
// series every page uses. Cached at the edge for five minutes.
//
// Never a dead end. A currency Coingecko has no history for (KES, GHS, COP and 26 others) answers 200 with the dollar series at
// today's rate and `converted` set. Only a real, total outage answers an error, and then with a 502 and a plain sentence.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const asset = u.searchParams.get("asset") ?? "";
  const cur = (u.searchParams.get("cur") ?? "").toLowerCase();
  if (!tmAsset(asset) || !isFiat(cur)) return NextResponse.json({ error: "Unknown asset or currency." }, { status: 400 });
  if (!(await paced(`tm:${await ipKey()}`, 60, 10 * 60_000))) return NextResponse.json({ error: "Too many requests from here. Wait a minute and try again." }, { status: 429, headers: { "retry-after": "60" } });
  const s = await getTmSeries(asset, cur).catch(() => null);
  if (!s) return NextResponse.json({ error: "Coingecko didn't return prices for this asset just now. Try again in a minute.", asset, cur, historyCurrency: hasHistory(cur) }, { status: 502, headers: { "cache-control": "no-store" } });
  const y = yearOf(s);
  return NextResponse.json(
    {
      ...s,
      // The one year figure, the "given on" date and the capture time, exactly as every page prints them.
      baseline: y,
      // Set when this currency has no Coingecko history: `converted.note` ("converted at today's rate") must be shown next to the numbers.
      fallback: s.converted ? { kind: "converted", note: s.converted.note || CONVERTED_NOTE, rate: s.converted.rate, from: "usd" } : null,
    },
    { headers: { "cache-control": "public, s-maxage=300, stale-while-revalidate=600" } },
  );
}
