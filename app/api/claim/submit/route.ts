import { submitClaim, explorer } from "@/lib/solana/relayer";
import { revalidatePath } from "next/cache";
import { store } from "@/lib/store";
import { body, fail, ipKey, isB58, ok } from "@/lib/api";
import { failedTooOften, noteFailure } from "@/lib/limits";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const b = await body<{ gift: string; message: string; signature: string; recipient: string; action: "open" | "accept" }>(req);
  if (!b || !isB58(b.gift) || !isB58(b.recipient) || typeof b.message !== "string" || b.message.length > 4000 || !isB58(b.signature, 80, 90)) return fail("Bad request");
  const ip = await ipKey();
  if (await failedTooOften(`submit:${ip}`)) return fail("Too many refused attempts from here. Wait a few minutes.", 429);
  try {
    const sig = await submitClaim({ giftAddress: b.gift, message: b.message, signature: b.signature, recipient: b.recipient, action: b.action === "accept" ? "accept" : "open" });
    const meta = await store.getGift(b.gift);
    if (meta && b.action === "open") await store.putGift({ ...meta, openSig: sig, openedBy: b.recipient });
    // The gift page is cached (ISR). Drop the cached copies now so the next view shows the new state, not "Sealed".
    try { revalidatePath("/v/[vc]/g/[id]", "page"); revalidatePath("/v/[vc]/me", "page"); } catch { /* best effort */ }
    return ok({ signature: sig, proof: explorer("tx", sig) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "The network refused this. Your gift is safe; try again.";
    if (/^Refused|signature didn't check/.test(msg)) await noteFailure(`submit:${ip}`);
    return fail(msg, 400);
  }
}
