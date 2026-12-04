import { potPricing } from "@/lib/potprice";
import { store } from "@/lib/store";
import { PRACTICE } from "@/lib/catalogue";
import { getPriceBook, priceIn } from "@/lib/market";
import { buildChip, floorOk, paced, rentBudgetLeft, buildsPerIpOk, sponsoredAccountOk, isHouse, practiceRaw, readGift } from "@/lib/solana/relayer";
import { rawToUi } from "@/lib/amount";
import { ipKey } from "@/lib/api";
import { signThanks } from "@/lib/actions-server";
import { actionError, actionJson, actionOptions, cleanAmount, cleanName, cleanNote, siteOf, CHIP_MAX_USD, CHIP_MIN_USD } from "@/lib/actions";
import { isPubkey, potCard, potNow, viewerFiat } from "@/lib/actions-server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Pot chip-in Blink and Solana Pay transaction request, one endpoint.
//   GET  -> the pot card (Action: icon/title/description/label/links.actions; Solana Pay reads label + icon).
//   POST {account} -> a devnet chip-in transaction (relayer pays fees, practice mint stands in for the swap) + links.next
//   chaining to .../thanks, which verifies the signature on chain, writes the wall and answers with a "thank you, here's the wall" card.
export const OPTIONS = actionOptions;

export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const pot = await store.getPot(slug);
  if (!pot) return actionError("No pot here. Check the link on the invitation.", 404);
  const n = await potNow(pot, viewerFiat(req));
  return actionJson(potCard(siteOf(req), n));
}

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const u = new URL(req.url);
  let account: unknown;
  try { account = (await req.json())?.account; } catch { /* handled below */ }
  if (!isPubkey(account)) return actionError("The request needs a valid Solana account.");
  const pot = await store.getPot(slug);
  if (!pot) return actionError("No pot here.", 404);
  if (isHouse(account)) return actionError("That address belongs to Keepsake's own fee wallet. Use your own wallet.", 403);
  const amount = cleanAmount(u.searchParams.get("amount"));
  if (amount == null) return actionError(`Chip in $${CHIP_MIN_USD} to $${CHIP_MAX_USD} during the beta.`);
  const name = cleanName(u.searchParams.get("name")) || "A guest";
  const note = cleanNote(u.searchParams.get("note"));
  if (!await paced(`chip:${await ipKey()}`, 10, 10 * 60_000)) return actionError("Too many chip-ins from here. Try again in a few minutes.", 429);
  if (!(await floorOk("create"))) return actionError("Chip-ins are paused while the fee wallet is topped up.", 503);
  const g = await readGift(pot.gift);
  if (!g?.account) return actionError("This pot has been opened already.", 409);
  if (g.account.potClosed) return actionError("The organiser closed this pot to new chip-ins.", 409);
  if (g.account.sender !== pot.organiser) return actionError("This pot's link no longer matches its organiser, so chip-ins are switched off for it.", 403);
  const pr = await potPricing(pot); const p = pr.p;
  const book = await getPriceBook();
  const pu = priceIn(book, pr.mirrors, "usd");
  if (!pu) return actionError("Live prices are unavailable, so we can't size the chip-in. Try again in a minute.", 503);
  if (rawToUi(Number(g.account.totalIn), p.decimals, pr.multiplier) * pu + amount > 1000) return actionError("This pot is at its $1,000 beta cap.", 409);
  if (!await buildsPerIpOk(await ipKey())) return actionError("Too many chip-ins asked for from here today. Try again tomorrow.", 429);
  if (!await rentBudgetLeft()) return actionError("Today's sponsored chip-ins are used up for everyone. Try again tomorrow.", 429);
  if (!await sponsoredAccountOk(account)) return actionError("Too many sponsored accounts were opened for this wallet today. Try again tomorrow.", 429);
  try {
    const { raw } = await practiceRaw(pot.basket, amount, pu);
    const built = await buildChip({ gift: pot.gift, contributor: account, basket: pot.basket, amountRaw: raw });
    const site = siteOf(req);
    const next = new URLSearchParams(signThanks(slug, account, name, note, built.units));
    return actionJson({
      type: "transaction",
      transaction: built.tx,
      message: `Chipping in $${amount} to ${pot.names}'s pot (practice ${p.symbol}, Solana devnet). Your name on the wall: ${name}.`,
      links: { next: { type: "post", href: `${site}/api/actions/pot/${encodeURIComponent(slug)}/thanks?${next.toString()}` } },
    });
  } catch (e) {
    return actionError(e instanceof Error ? e.message.slice(0, 200) : "Couldn't build the chip-in. Try again.", 500);
  }
}
