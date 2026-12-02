import { giftStatus } from "@/lib/gifts";
import { isFiat } from "@/lib/fiat";
import { body, fail, isB58, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

// POST {gifts: string[], fiat}: status and value now for the gifts this browser remembers.
export async function POST(req: Request) {
  const b = await body<{ gifts?: unknown; fiat?: string }>(req);
  if (!b || !Array.isArray(b.gifts)) return fail("Bad request");
  const fiat = b.fiat && isFiat(b.fiat) ? b.fiat.toLowerCase() : "usd";
  const ids = Array.from(new Set(b.gifts.filter((g) => isB58(g)))).slice(0, 40) as string[];
  const rows = await Promise.all(ids.map((id) => giftStatus(id, fiat).catch(() => null)));
  return ok({ fiat, gifts: rows.filter(Boolean) }, { headers: { "cache-control": "no-store" } });
}
