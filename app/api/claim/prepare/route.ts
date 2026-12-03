import { PublicKey } from "@solana/web3.js";
import { readGift, prepareClaim, paced, floorOk } from "@/lib/solana/relayer";
import { mintAllowed } from "@/lib/solana/allow";
import { body, fail, ipKey, isB58, ok } from "@/lib/api";
import { failedTooOften, noteFailure } from "@/lib/limits";

export const dynamic = "force-dynamic";

// Builds the open (or accept) message. The browser checks it, signs it with the link's key,
// and sends back one signature. We never see the key, and we remember nothing between the two
// calls, so a stranger cannot overwrite or lock anyone else's claim: the caller must name the
// link's public key, and only a signature from that key can ever be submitted.
export async function POST(req: Request) {
  const b = await body<{ gift: string; recipient: string; claim: string; action: "open" | "accept" }>(req);
  if (!b || !isB58(b.gift) || !isB58(b.recipient) || !isB58(b.claim)) return fail("Bad request");
  try { new PublicKey(b.recipient); new PublicKey(b.claim); } catch { return fail("That wallet address isn't valid."); }
  const ip = await ipKey();
  if (await failedTooOften(`claim:${ip}`)) return fail("Too many wrong links from here. Wait a few minutes and try again.", 429);
  if (!await paced(`claim:${ip}`, 40, 10 * 60_000)) return fail("Too many tries. Wait a minute and try again.", 429);
  if (!(await floorOk("open"))) return fail("The fee wallet is empty right now. Your gift is safe; try again later.", 503);
  const g = await readGift(b.gift);
  if (!g) return fail("We couldn't reach the network. Try again in a moment.", 503);
  if (!g.account) return fail("This gift has already been opened or cancelled.", 409);
  const a = g.account;
  if (a.claimKey !== b.claim) {
    await noteFailure(`claim:${ip}`);
    return fail("This link doesn't match the gift. Check you copied the whole link.", 404);
  }
  if (!mintAllowed(a.mint)) return fail("This token isn't one Keepsake sponsors.", 403);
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
