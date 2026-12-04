import { store } from "@/lib/store";
import { PRACTICE, basketById } from "@/lib/catalogue";
import { getPriceBook, priceIn } from "@/lib/market";
import { giftStatus } from "@/lib/gifts";
import { buildCancel, buildTopUp, isHouse, floorOk, paced, practiceRaw, readGift, vaultBalance } from "@/lib/solana/relayer";
import { rawToUi } from "@/lib/amount";
import { formatFiat } from "@/lib/fiat";
import { ipKey, isB58 } from "@/lib/api";
import { actionError, actionJson, actionOptions, cleanAmount, siteOf } from "@/lib/actions";
import { isPubkey, potCard, potNow, usd0, viewerFiat } from "@/lib/actions-server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
export const OPTIONS = actionOptions;

// Gift Blink. [id] is the gift's on-chain address (public). The claim key is a secret that lives only in the gift link's #fragment: it is
// never stored by Keepsake, so this card cannot show it, and the sealed note is ciphertext we do not return.
//   GET  -> the sealed gift card: what it is, its state and date, value now in the viewer's currency, and the actions
//   POST ?do=topup&amount=N {account} -> top-up tx (the program only lets the gift's sender deposit)
//   POST ?do=cancel {account}         -> cancel tx (sender only, only while nobody has accepted it)
// A pot's address answers with the pot's chip-in card instead.

const STATE_LINE: Record<string, string> = {
  sealed: "Sealed. It opens for the recipient on its date.",
  ready: "Waiting to be opened by whoever holds the link.",
  accepted: "Accepted by a wallet; it opens on the date.",
  opened: "Opened. The gift has reached its recipient.",
  cancelled: "Cancelled by the sender and returned.",
  emptied: "The issuer moved the tokens out of the vault.",
  paused: "The issuer has paused this token. The gift is safe.",
  gone: "This gift is no longer on chain: it was opened or cancelled.",
  unknown: "The network did not answer. Try again in a moment.",
};

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!isB58(id)) return actionError("That is not a gift address.", 404);
  const meta = await store.getGift(id);
  if (!meta) return actionError("No gift here.", 404);
  const site = siteOf(req);
  const fiat = viewerFiat(req);
  if (meta.kind === "pot" && meta.potSlug) {
    const pot = await store.getPot(meta.potSlug);
    if (pot) return actionJson(potCard(site, await potNow(pot, fiat)));
  }
  const s = await giftStatus(id, fiat);
  if (!s) return actionError("No gift here.", 404);
  const b = basketById(meta.basket)!;
  const chain = await readGift(id);
  const open = chain?.account?.status === "open";
  const when = s.unlockTs ? new Date(s.unlockTs * 1000).toISOString().slice(0, 10) : null;
  const value = s.valueNow != null ? `Worth ${formatFiat(s.valueNow, fiat)} now, from $${meta.usdAtGift} when it was wrapped.` : `Wrapped at $${meta.usdAtGift}.`;
  const live = s.state === "sealed" || s.state === "ready" || s.state === "accepted";
  const actions: Record<string, unknown>[] = [];
  if (live && open) {
    actions.push(
      { type: "transaction", label: "Top up $10 (sender)", href: `${site}/api/actions/gift/${id}?do=topup&amount=10` },
      { type: "transaction", label: "Top up (sender)", href: `${site}/api/actions/gift/${id}?do=topup&amount={amount}`, parameters: [{ type: "number", name: "amount", label: "Dollars to add (1 to 100)", required: true, min: 1, max: 100 }] },
      { type: "transaction", label: "Cancel and take it back (sender)", href: `${site}/api/actions/gift/${id}?do=cancel` },
    );
  }
  actions.push({ type: "external-link", label: `Send a gift like this`, href: `${site}/send?basket=${meta.basket}` });
  return actionJson({
    type: "action",
    icon: `${site}/api/actions/og/gift/${id}.png`,
    title: `A sealed gift of ${b.short}`,
    description:
      `${STATE_LINE[s.state] ?? ""}${when && s.state === "sealed" ? ` Sealed until ${when}.` : ""} ${value} ` +
      `Only the link's owner can open it: the key to it is in the link, never on our servers, so this card shows no key and no message. ` +
      `Top up and cancel belong to the sender's wallet; the program refuses anyone else. Practice mode on Solana devnet.`,
    label: "Sealed gift",
    ...(live ? {} : { disabled: true, error: { message: STATE_LINE[s.state] ?? "This gift is closed." } }),
    links: { actions },
  });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const u = new URL(req.url);
  let account: unknown;
  try { account = (await req.json())?.account; } catch { /* below */ }
  if (!isPubkey(account)) return actionError("The request needs a valid Solana account.");
  if (!isB58(id)) return actionError("That is not a gift address.", 404);
  const meta = await store.getGift(id);
  const chain = await readGift(id);
  if (!meta) return actionError("No gift here.", 404);
  if (!chain) return actionError("We couldn't reach the network. Try again.", 503);
  const acc = chain.account;
  if (!acc) return actionError("This gift has already been opened or cancelled.", 409);
  if (acc.kind !== "single") return actionError("Pots take chip-ins through the pot link.", 409);
  if (acc.sender !== account) return actionError("Only the wallet that sent this gift can do that. Connect the sender's wallet.", 403);
  if (!await paced(`gift-blink:${await ipKey()}`, 20, 10 * 60_000)) return actionError("Too many tries. Wait a minute.", 429);
  const what = u.searchParams.get("do");
  try {
    if (what === "cancel") {
      if (acc.status !== "open") return actionError("This gift was already accepted, so it can't be cancelled.", 409);
      const transaction = await buildCancel({ gift: acc, giftAddress: id });
      return actionJson({ type: "transaction", transaction, message: "Cancelling the gift. The tokens go back to your wallet and the rent returns to our fee wallet." });
    }
    if (what === "topup") {
      // Practice gifts are made by the house wallet. A top-up is never built for the house identity: it would be a transaction the
      // server has already signed as that wallet, for any caller who names it.
      if (isHouse(account) || isHouse(acc.sender)) return actionError("This is a practice gift made by Keepsake's house wallet; it can't be topped up from a Blink.", 403);
      const amount = cleanAmount(u.searchParams.get("amount"), 10);
      if (amount == null) return actionError("Top up $1 to $100 during the beta.");
      if (acc.status !== "open" && acc.status !== "accepted") return actionError("This gift is closed.", 409);
      if (!(await floorOk("create"))) return actionError("Top-ups are paused while the fee wallet is topped up.", 503);
      const p = PRACTICE[meta.basket];
      const book = await getPriceBook();
      const pu = priceIn(book, p.mirrors, "usd");
      if (!pu) return actionError("Live prices are unavailable, so we can't size the top-up. Try again in a minute.", 503);
      const vault = await vaultBalance(id, acc.mint, acc.tokenProgram);
      const nowUsd = rawToUi(vault ?? acc.totalIn, p.decimals, p.multiplier) * pu;
      if (nowUsd + amount > 100) return actionError(`Gifts are capped at $100 during the beta; this one holds ${usd0(nowUsd)}.`, 409);
      const { raw } = await practiceRaw(meta.basket, amount, pu);
      const transaction = await buildTopUp({ gift: id, sender: account, basket: meta.basket, amountRaw: raw });
      return actionJson({ type: "transaction", transaction, message: `Adding $${amount} of practice ${p.symbol} to the sealed gift (Solana devnet).` });
    }
  } catch (e) {
    return actionError(e instanceof Error ? e.message.slice(0, 200) : "Couldn't build that. Try again.", 500);
  }
  return actionError("Unknown action.");
}
