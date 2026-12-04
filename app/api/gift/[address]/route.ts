import { revalidatePath } from "next/cache";
import { cacheGet } from "@/lib/cache";
import { readGift, openAccepted, buildCancel, buildClosePot, relayClientSigned, explorer, paced } from "@/lib/solana/relayer";
import { store } from "@/lib/store";
import { PublicKey } from "@solana/web3.js";
import { checkSenderTx } from "@/lib/solana/verify";
import { body, fail, ipKey, isB58, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

// GET: the gift's chain state. POST {action}: "release" (anyone, accepted + past date),
// "cancel-build" / "close-pot-build" (returns a tx for the sender to sign), "relay" (sends the sender-signed tx).
export async function GET(_: Request, ctx: { params: Promise<{ address: string }> }) {
  const { address } = await ctx.params;
  if (!isB58(address)) return fail("Bad address");
  const g = await readGift(address);
  if (!g) return fail("Network unavailable", 503);
  const keeper = g.account ? null : (await cacheGet<{ sig: string; at: number }>("keeper-open", address))?.data ?? null;
  return ok({ account: g.account, openedByKeeper: keeper }, { headers: { "cache-control": "public, s-maxage=5, stale-while-revalidate=30" } });
}

export async function POST(req: Request, ctx: { params: Promise<{ address: string }> }) {
  const { address } = await ctx.params;
  const b = await body<{ action: string; tx?: string; sender?: string }>(req);
  if (!isB58(address) || !b) return fail("Bad request");
  if (!await paced(`gift:${await ipKey()}`, 30, 10 * 60_000)) return fail("Too many tries. Wait a minute.", 429);
  const g = await readGift(address);
  if (!g) return fail("We couldn't reach the network. Try again.", 503);
  const meta = await store.getGift(address);
  if (b.action === "release") {
    if (!g.account) return fail("Already opened.", 409);
    if (g.account.status !== "accepted") return fail("This gift hasn't been accepted yet.", 409);
    if (g.account.unlockTs * 1000 > Date.now()) return fail("Not yet: the seal opens on its date.", 409);
    try {
      const sig = await openAccepted({ giftAddress: address, gift: g.account });
      if (meta) await store.putGift({ ...meta, openSig: sig, openedBy: g.account.recipient ?? undefined });
      try { revalidatePath("/v/[vc]/g/[id]", "page"); } catch { /* best effort */ }
      return ok({ signature: sig, proof: explorer("tx", sig) });
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Couldn't open it", 400);
    }
  }
  if (b.action === "cancel-build" || b.action === "close-pot-build") {
    if (!g.account) return fail("This gift has already been opened or cancelled.", 409);
    if (b.sender !== g.account.sender) return fail("Only the person who sent the gift can do that.", 403);
    if (b.action === "cancel-build" && g.account.status !== "open") return fail("This gift was already accepted, so it can't be cancelled.", 409);
    const tx = b.action === "cancel-build" ? await buildCancel({ gift: g.account, giftAddress: address }) : await buildClosePot({ gift: g.account, giftAddress: address });
    return ok({ tx });
  }
  if (b.action === "relay-cancel" || b.action === "relay-close-pot") {
    if (!b.tx) return fail("Bad request");
    if (!g.account) return fail("This gift has already been opened or cancelled.", 409);
    // Only the sender's own cancel / close of THIS gift is relayed and recorded, never some other transaction.
    const chk = checkSenderTx({ txB64: b.tx, gift: new PublicKey(address), sender: new PublicKey(g.account.sender), kind: b.action === "relay-cancel" ? "cancel" : "close_pot" });
    if (!chk.ok) return fail(chk.reason, 400);
    try {
      const sig = await relayClientSigned(b.tx);
      if (meta && b.action === "relay-cancel") await store.putGift({ ...meta, cancelSig: sig });
      try { revalidatePath("/v/[vc]/g/[id]", "page"); } catch { /* best effort */ }
      return ok({ signature: sig, proof: explorer("tx", sig) });
    } catch (e) {
      return fail(e instanceof Error ? e.message : "The network refused this.", 400);
    }
  }
  return fail("Unknown action");
}
