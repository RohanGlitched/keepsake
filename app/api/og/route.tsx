import { ogCard } from "@/lib/og";
import { getTmSeries } from "@/lib/timemachine";
import { indexFor, parseSpec, tmAsset, tmCompute } from "@/lib/tm";
import { fiatName, formatFiat, formatPct, isFiat } from "@/lib/fiat";

const CACHE = { "cache-control": "public, s-maxage=3600, stale-while-revalidate=86400" };

// Share cards. kind=gift (generic: a gift link never shows an amount or a name), pot (the pot's public name), tm (the time machine), tmr (one time machine result).
export async function GET(req: Request) {
  const u = new URL(req.url);
  const kind = u.searchParams.get("kind") ?? "brand";
  const done = async (p: Response | Promise<Response>) => { const img = await p; for (const [k, v] of Object.entries(CACHE)) img.headers.set(k, v); return img; };
  if (kind === "gift") return done(ogCard({ eyebrow: "A gift for you", title: "Someone sent you a slice of something real", sub: "Open it on your phone and see what it is worth in your own money.", foot: "Practice mode: no real money moves yet" }));
  if (kind === "pot") {
    const name = (u.searchParams.get("name") ?? "").replace(/[^\p{L}\p{N} &'.,-]/gu, "").slice(0, 48).trim();
    return done(ogCard({ eyebrow: "Group pot", title: name ? `Chip in to ${name}'s pot` : "Chip in to a group pot", sub: "Everyone sees the total in their own currency.", foot: "Practice mode: no real money moves yet" }));
  }
  if (kind === "tm") return done(ogCard({ eyebrow: "Gift time machine", title: "What would a gift from a year ago be worth today?", sub: "Pick the S&P 500, NVIDIA, gold or Bitcoin, and your currency.", foot: "Real daily prices from Coingecko" }));
  if (kind === "tmr") {
    const p = parseSpec(u.searchParams.get("spec") ?? "");
    const a = p && tmAsset(p.asset);
    if (p && a && isFiat(p.cur)) {
      const s = await getTmSeries(a.id, p.cur).catch(() => null);
      if (s) {
        const i = indexFor(s.times, p.ms), r = tmCompute(s, i, p.amount, fiatName(p.cur));
        const d = new Date(r.startMs).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
        return done(ogCard({ fin: a.id, eyebrow: "Gift time machine", title: `${formatFiat(r.given, s.fiat)} of ${a.short} on ${d} is worth`, big: formatFiat(r.worth, s.fiat), sub: `${formatPct(r.pctLocal)} in ${fiatName(s.fiat)}, ${formatPct(r.pctUsd)} in dollars`, line: s.local.slice(i), foot: "Data provided by Coingecko" }));
      }
    }
  }
  return done(ogCard({ eyebrow: "", title: "Give a slice of something real", sub: "The S&P 500, gold or Bitcoin as a gift link, opened in their own currency." }));
}
