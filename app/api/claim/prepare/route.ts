import { PublicKey } from "@solana/web3.js";
import { readGift, prepareClaim, paced, floorOk } from "@/lib/solana/relayer";
import { body, fail, ipKey, isB58, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

// Builds the open (or accept) message. The browser checks it, signs it with the link's key,
// and sends back one signature. We never see the key.
export async function POST(req: Request) {
  const b = await body<{ gift: string; recipient: string; action: "open" | "accept" }>(req);
  if (!b || !isB58(b.gift) || !isB58(b.recipient)) return fail("Bad request");
  try { new PublicKey(b.recipient); } catch { return fail("That wallet address isn't valid."); }
  if (!paced(`claim:${await ipKey()}`, 20, 10 * 60_000) || !paced(`claim:${b.gift}`, 8, 10 * 60_000)) return fail("Too many tries. Wait a minute and try again.", 429);
  if (!(await floorOk("open"))) return fail("The fee wallet is empty right now. Your gift is safe; try again later.", 503);
  const g = await readGift(b.gift);
  if (!g) return fail("We couldn't reach the network. Try again in a moment.", 503);
  if (!g.account) return fail("This gift has already been opened or cancelled.", 409);
  const a = g.account;
  const action = b.action === "accept" ? "accept" : "open";
  if (action === "open" && a.unlockTs * 1000 > Date.now()) return fail("This gift is sealed until its date. You can accept it now.", 409);
  if (a.status === "accepted" && a.recipient !== b.recipient) return fail("This gift was accepted by a different wallet.", 409);
  if (a.status === "cancelled") return fail("The sender cancelled this gift.", 409);
  try {
    const p = await prepareClaim({ giftAddress: b.gift, gift: a, recipient: b.recipient, action });
    return ok({ ...p, mint: a.mint, program: a.tokenProgram, claim: a.claimKey, action });
  } catch {
    return fail("We couldn't prepare the gift right now. Try again in a moment.", 503);
  }
}
