import { potPricing } from "@/lib/potprice";
import { PublicKey } from "@solana/web3.js";
import { store } from "@/lib/store";
import { PRACTICE } from "@/lib/catalogue";
import { getPriceBook, priceIn } from "@/lib/market";
import { potWithChain } from "@/lib/closed";
import { crankByAddress } from "@/lib/solana/keeper";
import { buildCancel, buildChip, listChips, readGift, relayClientSigned, vaultBalance, explorer, practiceRaw, paced, floorOk, rentBudgetLeft, spendRent, buildsPerIpOk, sponsoredAccountOk, isHouse } from "@/lib/solana/relayer";
import { rawToUi } from "@/lib/amount";
import { body, fail, ipKey, isB58, ok } from "@/lib/api";
import { cacheGet, cacheSet } from "@/lib/cache";
import { chipPda } from "@/lib/solana/program";
import { messageHash } from "@/lib/builds";
import { checkSenderTx } from "@/lib/solana/verify";
import { verifyChip } from "@/lib/actions-server";

export const dynamic = "force-dynamic";

// GET: pot totals straight from the vault on chain, plus the contributor wall.
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const fiat = (new URL(req.url).searchParams.get("fiat") || "usd").toLowerCase();
  const stored = await store.getPot(slug);
  if (!stored) return fail("No pot here", 404);
  const pot = await potWithChain(stored);
  const pr = await potPricing(pot); const p = pr.p;
  const [g, vault, chips, book] = await Promise.all([readGift(pot.gift), vaultBalance(pot.gift, p.mint, p.program), listChips(pot.gift), getPriceBook()]);
  const ui = vault ? rawToUi(vault, p.decimals, pr.multiplier) : 0;
  const px = priceIn(book, pr.mirrors, fiat);
  const pxUsd = priceIn(book, pr.mirrors, "usd");
  return ok(
    {
      open: Boolean(g?.account),
      status: g?.account?.status ?? "opened",
      potClosed: g?.account?.potClosed ?? true,
      unlockTs: g?.account?.unlockTs ?? 0,
      tokenUi: ui,
      total: px != null ? ui * px : null,
      totalUsd: pxUsd != null ? ui * pxUsd : null,
      contributors: g?.account?.contributors ?? pot.chips.length,
      onChainChips: chips?.length ?? null,
      wall: pot.chips.slice().reverse().map((c) => ({ name: c.name, note: c.note, usd: c.usd, ts: c.ts, proof: c.sig.startsWith("chain:") ? explorer("address", c.contributor) : explorer("tx", c.sig), value: px != null ? rawToUi(c.amountRaw, p.decimals, pr.multiplier) * px : null })),
      fetchedAt: book.fetchedAt,
    },
    { headers: { "cache-control": "public, s-maxage=10, stale-while-revalidate=30" } },
  );
}

type ChipIn = { action: "build" | "submit"; contributor: string; usd: number; name?: string; note?: string; country?: string; tx?: string };

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const b = await body<ChipIn>(req);
  const pot = await store.getPot(slug);
  if (!pot) return fail("No pot here", 404);
  // Organiser: cancel the pot and refund every guest. Cancel is signed by the organiser; the refunds are
  // permissionless cranks the server runs straight after (the keeper finishes any it couldn't).
  const raw = b as unknown as { action?: string; sender?: string; tx?: string } | null;
  if (raw?.action === "cancel-build" || raw?.action === "relay-cancel") {
    const g = await readGift(pot.gift);
    if (!g?.account) return fail("This pot has already been opened or cancelled.", 409);
    // The program itself requires the sender's signature, so relaying needs no second identity check.
    if (raw.action === "cancel-build" && raw.sender !== g.account.sender) return fail("Only the organiser can cancel the pot.", 403);
    if (g.account.status !== "open") return fail("The couple already accepted this pot, so it can't be cancelled.", 409);
    if (raw.action === "cancel-build") return ok({ tx: await buildCancel({ gift: g.account, giftAddress: pot.gift }) });
    if (!raw.tx) return fail("Bad request");
    // Only the organiser's own cancel of this pot is relayed, never some other transaction.
    const chk = checkSenderTx({ txB64: raw.tx, gift: new PublicKey(pot.gift), sender: new PublicKey(g.account.sender), kind: "cancel" });
    if (!chk.ok) return fail(chk.reason, 400);
    try {
      const sig = await relayClientSigned(raw.tx);
      const refunds = await crankByAddress(pot.gift).catch(() => []);
      return ok({ signature: sig, proof: explorer("tx", sig), refunds });
    } catch (e) {
      return fail(e instanceof Error ? e.message : "The network refused this.", 400);
    }
  }
  if (!b || !isB58(b.contributor)) return fail("Bad request");
  try { new PublicKey(b.contributor); } catch { return fail("Bad wallet"); }
  if (isHouse(b.contributor)) return fail("That address belongs to Keepsake's own fee wallet. Use your own wallet.", 403);
  const pr = await potPricing(pot); const p = pr.p;
  if (b.action === "build") {
    if (!await paced(`chip:${await ipKey()}`, 10, 10 * 60_000)) return fail("Too many chip-ins from here. Try again in a few minutes.", 429);
    if (!(await floorOk("create"))) return fail("Chip-ins are paused while the fee wallet is topped up.", 503);
    const usd = Number(b.usd);
    if (!Number.isFinite(usd) || usd < 1 || usd > 100) return fail("Chip in $1 to $100 during the beta.");
    const g = await readGift(pot.gift);
    if (!g?.account) return fail("This pot has been opened already.", 409);
    if (g.account.mint !== p.mint) return fail("This pot doesn't hold the token it should. Chip-ins are switched off for it.", 403);
    if (g.account.sender !== pot.organiser) return fail("This pot's link no longer matches its organiser, so chip-ins are switched off for it.", 403);
    if (g.account.potClosed) return fail("The organiser closed this pot to new chip-ins.", 409);
    const total = Number(g.account.totalIn);
    const book = await getPriceBook();
    const pu = priceIn(book, pr.mirrors, "usd");
    if (!pu) return fail("Live prices are unavailable, so we can't size the chip-in. Try again in a minute.", 503);
    if (rawToUi(total, p.decimals, pr.multiplier) * pu + usd > 1000) return fail("This pot is at its $1,000 beta cap.");
    if (!await buildsPerIpOk(await ipKey())) return fail("Too many chip-ins asked for from here today. Try again tomorrow.", 429);
    if (!await rentBudgetLeft()) return fail("Today's sponsored chip-ins are used up for everyone. Try again tomorrow.", 429);
    if (!await sponsoredAccountOk(b.contributor)) return fail("Too many sponsored accounts were opened for this wallet today. Try again tomorrow.", 429);
    const { raw } = await practiceRaw(pot.basket, usd, pu);
    const built = await buildChip({ gift: pot.gift, contributor: b.contributor, basket: pot.basket, amountRaw: raw });
    // Keyed by the built transaction's message hash, so nobody naming this guest can overwrite their pending chip-in.
    await cacheSet("chip", `${slug}:${messageHash(built.tx)}`, { contributor: b.contributor, usd, raw: raw.toString(), name: (b.name || "A guest").slice(0, 40), note: (b.note || "").slice(0, 140), country: (b.country || "").slice(0, 2), msgHash: messageHash(built.tx) });
    return ok({ tx: built.tx, chip: built.chip });
  }
  if (b.action === "submit") {
    if (!b.tx) return fail("This chip-in took too long. Start again; nothing was sent.");
    // Only the transaction we built for this chip-in is relayed: the pending record is found by the tx's own message hash.
    let hash = "";
    try { hash = messageHash(b.tx); } catch { /* malformed */ }
    const pending = hash ? await cacheGet<{ contributor: string; usd: number; raw: string; name: string; note: string; country: string; msgHash?: string }>("chip", `${slug}:${hash}`, 15 * 60_000) : null;
    if (!pending) return fail("That isn't a chip-in we prepared (or it took too long), so nothing was sent. Start again.", 400);
    if (pending.data.contributor !== b.contributor) return fail("That chip-in was prepared for a different wallet, so nothing was sent.", 400);
    try {
      const sig = await relayClientSigned(b.tx);
      await spendRent();
      // The wall is written from what the chain says this transaction deposited, never from what the request claimed.
      const verified = await verifyChip(sig, b.contributor, pot.gift);
      if (!verified) return fail("The chip-in didn't show up on chain as a deposit into this pot, so the wall wasn't written.", 409);
      const pr = await potPricing(pot);
      const pu = priceIn(await getPriceBook(), pr.mirrors, "usd");
      const usd = pu ? Math.round(rawToUi(verified.raw, pr.p.decimals, pr.multiplier) * pu * 100) / 100 : 0;
      await store.addChip(slug, { contributor: b.contributor, name: pending.data.name, note: pending.data.note, amountRaw: verified.raw.toString(), usd, ts: Math.floor(Date.now() / 1000), sig, country: pending.data.country });
      return ok({ signature: sig, proof: explorer("tx", sig), chip: chipPda(new PublicKey(pot.gift), new PublicKey(b.contributor))[0].toBase58() });
    } catch (e) {
      return fail(e instanceof Error ? e.message : "The network refused this.", 400);
    }
  }
  return fail("Unknown action");
}
