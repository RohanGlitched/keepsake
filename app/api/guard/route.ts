import { guard } from "@/lib/guard";
import { fail, ipKey, isB58, ok } from "@/lib/api";
import { paced } from "@/lib/solana/relayer";

export const dynamic = "force-dynamic";

// GET /api/guard?mint=<address>: is this the real tokenized asset, or a look-alike?
export async function GET(req: Request) {
  const mint = new URL(req.url).searchParams.get("mint")?.trim() ?? "";
  if (!isB58(mint)) return fail("Paste a Solana token address (32 to 44 letters and numbers).");
  if (!await paced(`guard:${await ipKey()}`, 20, 60_000)) return fail("Too many checks. Wait a minute.", 429);
  return ok(await guard(mint), { headers: { "cache-control": "public, s-maxage=300, stale-while-revalidate=3600" } });
}
