import { submitClaim, explorer } from "@/lib/solana/relayer";
import { store } from "@/lib/store";
import { body, fail, isB58, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const b = await body<{ gift: string; message: string; signature: string; recipient: string; action: "open" | "accept" }>(req);
  if (!b || !isB58(b.gift) || typeof b.message !== "string" || !isB58(b.signature, 80, 90)) return fail("Bad request");
  try {
    const sig = await submitClaim({ giftAddress: b.gift, message: b.message, signature: b.signature });
    const meta = await store.getGift(b.gift);
    if (meta && b.action === "open") await store.putGift({ ...meta, openSig: sig, openedBy: b.recipient });
    return ok({ signature: sig, proof: explorer("tx", sig) });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "The network refused this. Your gift is safe; try again.", 400);
  }
}
