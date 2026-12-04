import { PublicKey, Transaction } from "@solana/web3.js";
import { choose } from "@/lib/choose";
import { guard } from "@/lib/guard";
import { basketById, PRACTICE } from "@/lib/catalogue";
import { basketFor } from "@/lib/eligibility";
import { countryName } from "@/lib/fiat";
import { getPriceBook, priceIn } from "@/lib/market";
import { buildCreate, faucet, floorOk, paced, rentBudgetLeft, spendRent, buildsPerIpOk, sponsoredAccountOk, isHouse, practiceRaw, readGift, relayClientSigned, relayerConfigured, explorer } from "@/lib/solana/relayer";
import { KIND_SINGLE, FLAG_PASSPHRASE } from "@/lib/solana/program";
import { store, type GiftMeta } from "@/lib/store";
import { CLUSTER } from "@/lib/rpc";
import { body, fail, ipKey, isB58, ok } from "@/lib/api";
import type { Sealed } from "@/lib/crypto/seal";

export const dynamic = "force-dynamic";

type In = { basket: string; usd: number; claim: string; country?: string; unlockTs?: number; protected?: boolean; occasion?: string; design?: number; note?: Sealed | null };

// "Try it without a wallet": a practice gift wrapped by Keepsake's own practice wallet, so a newcomer
// can make a gift, get the link and open it in a second tab with nothing installed. The claim key is
// still made in the browser and never sent here, only its public half. Practice tokens, devnet,
// small amounts, tight limits. The house wallet is the sender, so these can't be cancelled.
export async function POST(req: Request) {
  const b = await body<In>(req);
  if (!b || !isB58(b.claim)) return fail("Bad request");
  if (!relayerConfigured()) return fail("Practice gifts are switched off on this server.", 503);
  if (!(await floorOk("create"))) return fail("Practice gifts are paused while the fee wallet is topped up.", 503);
  if (!await paced(`practice:${await ipKey()}`, 10, 60 * 60_000) || !await paced("practice:all", 400, 24 * 3600_000)) return fail("That's plenty of practice gifts for now. Try again in an hour.", 429);
  try { new PublicKey(b.claim); } catch { return fail("Bad claim key"); }
  const basket = basketById(b.basket);
  if (!basket) return fail("Unknown basket");
  const country = (b.country || "IN").toUpperCase().slice(0, 2);
  const el = basketFor(basket, country, countryName(country));
  if (!el.ok && !el.swapTo) return fail(el.reason || "Not available");
  const eff = el.swapTo ? basketById(el.swapTo)! : basket;
  const usd = Number(b.usd);
  if (!Number.isFinite(usd) || usd < 5 || usd > 25) return fail("Practice gifts are $5 to $25.");
  const now = Math.floor(Date.now() / 1000);
  const unlockTs = Math.max(0, Math.floor(Number(b.unlockTs) || 0));
  if (unlockTs && (unlockTs < now - 60 || unlockTs > now + 366 * 86400)) return fail("Practice gifts can be sealed for up to a year.");
  const p = PRACTICE[eff.id];
  if (!p) return fail("This box isn't available in practice mode yet.");
  const [pick, book] = await Promise.all([choose(eff.id, usd, country), getPriceBook()]);
  if (!pick || !pick.receipt.chosen) return fail("There's no token we'd recommend for this gift right now. Try again in a minute.", 503);
  const chosenRow = pick.receipt.rows.find((r) => r.symbol === pick.receipt.chosen);
  if (chosenRow) {
    const g = await guard(chosenRow.mint).catch(() => null);
    if (!g || !g.checked) return fail("We couldn't check the token against Coingecko right now (no answer, or too many requests), so nothing was wrapped. Try again in a minute.", 503);
    if (g.verdict !== "real") return fail(`We stopped this gift: ${g.headline}. Nothing was wrapped.`, 422);
  }
  const pricedAs = pick.receipt.rows.find((r) => r.symbol === pick.receipt.chosen)?.cgId ?? p.mirrors;
  const priceUsd = priceIn(book, pricedAs, "usd");
  if (!priceUsd) return fail("Live prices are unavailable right now. Try again in a minute.", 503);
  const { raw } = await practiceRaw(eff.id, usd, priceUsd);
  if (!await rentBudgetLeft()) return fail("Today's sponsored gifts are used up for everyone. Try again tomorrow.", 429);
  const house = faucet();
  try {
    const built = await buildCreate({
      basket: eff.id, sender: house.publicKey.toBase58(), claim: b.claim, amountRaw: raw, kind: KIND_SINGLE,
      flags: b.protected ? FLAG_PASSPHRASE : 0, unlockTs, receiptHash: Uint8Array.from(Buffer.from(pick.hash, "hex")),
    });
    const tx = Transaction.from(Buffer.from(built.tx, "base64"));
    tx.partialSign(house);
    const sig = await relayClientSigned(tx.serialize({ requireAllSignatures: true }).toString("base64"));
    await spendRent();
    const chain = await readGift(built.gift);
    const acc = chain?.account;
    if (!acc) return fail("The gift wasn't found on chain after sending. Check the proof link.", 500);
    const note = b.note && typeof b.note.iv === "string" && typeof b.note.ct === "string" && b.note.ct.length < 20_000 ? b.note : null;
    const meta: GiftMeta = {
      address: built.gift, cluster: CLUSTER, kind: "single", basket: eff.id, symbol: p.symbol, mint: acc.mint, program: acc.tokenProgram,
      decimals: p.decimals, mirrors: pricedAs, amountRaw: acc.totalIn, usdAtGift: usd, createdTs: acc.createdTs || now, unlockTs: acc.unlockTs, sender: acc.sender,
      recipientCountry: country, occasion: (b.occasion || "just-because").slice(0, 24), design: Math.max(0, Math.min(2, Number(b.design) || 0)), protected: Boolean(b.protected),
      note, receiptHash: pick.hash, createSig: sig, practice: true,
      // The vault holds the practice token (`symbol`, `mint`); this is the real token it stands in for and is priced as.
      pricedAs: chosenRow ? { symbol: chosenRow.symbol, name: chosenRow.name, mint: chosenRow.mint, cgId: chosenRow.cgId } : undefined,
    };
    await store.putGift(meta);
    return ok({
      gift: built.gift, signature: sig, proof: explorer("tx", sig), vault: explorer("address", built.gift),
      // `practice`: the devnet token in the vault (pSPY). `chosen`: the real token the pick named and the gift is priced as (SPYx).
      practice: p.symbol, practiceMint: acc.mint, chosen: pick.receipt.chosen, chosenMint: chosenRow?.mint ?? null, chosenName: chosenRow?.name ?? null, swappedTo: el.swapTo ?? null,
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Couldn't make the practice gift", 500);
  }
}
