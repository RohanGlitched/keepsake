import { potPricing } from "@/lib/potprice";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { store } from "@/lib/store";
import { PRACTICE } from "@/lib/catalogue";
import { getPriceBook, priceIn } from "@/lib/market";
import { buildChip, floorOk, paced, rentBudgetLeft, spendRent, buildsPerIpOk, practiceRaw, readGift, relayClientSigned, explorer } from "@/lib/solana/relayer";
import { verifyChip } from "@/lib/actions-server";
import { rawToUi } from "@/lib/amount";
import { body, fail, ipKey, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

// "Chip in without a wallet": a practice chip-in for a pot guest who has nothing installed. A one-time
// wallet is made here, signs the deposit and is thrown away, so the practice dollars it holds can't be
// refunded to anyone. The guest's name and note go on the wall like any other chip-in.
export async function POST(req: Request) {
  const b = await body<{ slug: string; usd: number; name?: string; note?: string; country?: string }>(req);
  if (!b?.slug || typeof b.slug !== "string") return fail("Bad request");
  const pot = await store.getPot(b.slug);
  if (!pot) return fail("No pot here", 404);
  if (!await paced(`practicechip:${await ipKey()}`, 10, 60 * 60_000) || !await paced("practicechip:all", 600, 24 * 3600_000)) return fail("That's plenty of practice chip-ins for now. Try again in an hour.", 429);
  if (!(await floorOk("create"))) return fail("Chip-ins are paused while the fee wallet is topped up.", 503);
  const usd = Number(b.usd);
  if (!Number.isFinite(usd) || usd < 1 || usd > 50) return fail("Practice chip-ins are $1 to $50.");
  const pr = await potPricing(pot); const p = pr.p;
  const g = await readGift(pot.gift);
  if (!g?.account) return fail("This pot has been opened already.", 409);
  if (g.account.potClosed) return fail("The organiser closed this pot to new chip-ins.", 409);
  if (g.account.mint !== p.mint) return fail("This pot doesn't hold the token it should.", 403);
  const book = await getPriceBook();
  const pu = priceIn(book, pr.mirrors, "usd");
  if (!pu) return fail("Live prices are unavailable, so we can't size the chip-in. Try again in a minute.", 503);
  if (rawToUi(Number(g.account.totalIn), p.decimals, pr.multiplier) * pu + usd > 1000) return fail("This pot is at its $1,000 beta cap.");
  if (g.account.sender !== pot.organiser) return fail("This pot's link no longer matches its organiser, so chip-ins are switched off for it.", 403);
  if (!await rentBudgetLeft()) return fail("Today's sponsored chip-ins are used up for everyone. Try again tomorrow.", 429);
  const guest = Keypair.generate();
  try {
    const { raw } = await practiceRaw(pot.basket, usd, pu);
    const built = await buildChip({ gift: pot.gift, contributor: guest.publicKey.toBase58(), basket: pot.basket, amountRaw: raw });
    const tx = Transaction.from(Buffer.from(built.tx, "base64"));
    tx.partialSign(guest);
    const sig = await relayClientSigned(tx.serialize({ requireAllSignatures: true }).toString("base64"));
    await spendRent();
    // Wall entry from the chain, not from the request: the deposit's own amount, priced with the pot's token.
    const verified = await verifyChip(sig, guest.publicKey.toBase58(), pot.gift);
    if (!verified) return fail("The chip-in didn't show up on chain as a deposit into this pot, so the wall wasn't written.", 409);
    const usdOnChain = Math.round(rawToUi(verified.raw, pr.p.decimals, pr.multiplier) * pu * 100) / 100;
    await store.addChip(pot.slug, { contributor: guest.publicKey.toBase58(), name: (b.name || "A guest").slice(0, 40), note: (b.note || "").slice(0, 140), amountRaw: verified.raw.toString(), usd: usdOnChain, ts: Math.floor(Date.now() / 1000), sig, country: (b.country || "").slice(0, 2), practice: true });
    return ok({ signature: sig, proof: explorer("tx", sig), chip: built.chip });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "The network refused this.", 400);
  }
}
