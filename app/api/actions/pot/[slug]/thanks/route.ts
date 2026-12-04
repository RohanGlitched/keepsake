import { potPricing } from "@/lib/potprice";
import { store } from "@/lib/store";
import { PRACTICE, basketById } from "@/lib/catalogue";
import { getPriceBook, priceIn } from "@/lib/market";
import { explorer, spendRent } from "@/lib/solana/relayer";
import { rawToUi } from "@/lib/amount";
import { actionError, actionJson, actionOptions, cleanName, cleanNote, siteOf, potActionUrl } from "@/lib/actions";
import { paced } from "@/lib/solana/relayer";
import { ipKey } from "@/lib/api";
import { isPubkey, usd0, verifyChip, thanksValid } from "@/lib/actions-server";

export const dynamic = "force-dynamic";
export const maxDuration = 25;
export const OPTIONS = actionOptions;

// Action chaining step (links.next, type "post"): the wallet POSTs {account, signature} after it sent the chip-in.
// We check the signature on chain (a successful Keepsake deposit by that account into this pot), write the wall once, and answer
// with the next card: thank you, the wall, and what to do next.
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  let account: unknown, signature: unknown;
  try { const b = await req.json(); account = b?.account; signature = b?.signature; } catch { /* below */ }
  if (!isPubkey(account) || typeof signature !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(signature)) return actionError("The request needs the signer's account and the transaction signature.");
  if (!await paced(`thanks:${await ipKey()}`, 30, 10 * 60_000) || !await paced(`thanks:${slug}`, 300, 10 * 60_000)) return actionError("Too many requests. Try again in a few minutes.", 429);
  const pot = await store.getPot(slug);
  if (!pot) return actionError("No pot here.", 404);
  const site = siteOf(req);
  const pr = await potPricing(pot); const p = pr.p;
  const b = basketById(pot.basket)!;
  const proof = explorer("tx", signature);

  const verified = await verifyChip(signature, account, pot.gift);
  let line: string;
  // Name and note come only from the signed link we handed back in the chip-in step (a MAC over slug, account, name, note
  // and expiry). A stranger who rewrites the link or the query gets "A guest", never their own words on someone's entry.
  const u = new URL(req.url);
  const qn = cleanName(u.searchParams.get("name")), qt = cleanNote(u.searchParams.get("note"));
  const signed = thanksValid(slug, account, qn, qt, verified?.units ?? -1, u.searchParams.get("exp"), u.searchParams.get("t"));
  const name = signed ? qn || "A guest" : "A guest";
  const noteText = signed ? qt : "";
  if (verified) {
    const have = (await store.getPot(slug))?.chips.some((c) => c.sig === signature);
    const book = await getPriceBook();
    const pu = priceIn(book, pr.mirrors, "usd");
    const usd = pu ? Math.round(rawToUi(verified.raw, p.decimals, pr.multiplier) * pu * 100) / 100 : 0;
    // The wall is written only for a link we signed for this exact transaction. A stranger who calls this with someone else's
    // public signature gets a thank-you card and writes nothing, so they can't pin "A guest" on a real guest's entry first.
    // (The chip still shows on the wall: the pot page recovers deposits from the chain.)
    if (!have) await spendRent(); // a Blink chip-in landed (the wallet sent it, so this is where we learn of it)
    if (!have && signed) {
      await store.addChip(slug, { contributor: account, name, note: noteText, amountRaw: verified.raw.toString(), usd, ts: Math.floor(Date.now() / 1000), sig: signature });
    }
    line = `Thank you, ${name}. Your ${usd0(usd)} is in the pot on Solana devnet (${proof}).`;
  } else {
    line = `Your chip-in is not confirmed on devnet yet, so the wall has not been written. It will count once it confirms (${proof}).`;
  }
  const fresh = (await store.getPot(slug)) ?? pot;
  const wall = fresh.chips.slice().reverse().slice(0, 5).map((c) => `${c.name}: ${usd0(c.usd)}${c.note ? ` "${c.note.slice(0, 60)}"` : ""}`).join("; ");
  return actionJson({
    type: "action",
    icon: `${site}/api/actions/og/pot/${encodeURIComponent(slug)}.png?view=wall&t=${Date.now()}`,
    title: verified ? `Thank you, ${name}` : "Almost there",
    description: `${line} The wall so far: ${wall || "yours is the first"}. ${fresh.chips.length} ${fresh.chips.length === 1 ? "guest has" : "guests have"} chipped in to ${b.short}.`,
    label: "The wall",
    links: {
      actions: [
        { type: "transaction", label: "Chip in again: $10", href: potActionUrl(site, slug, { amount: 10 }) },
        { type: "external-link", label: "See the wall", href: `${site}/pot/${encodeURIComponent(slug)}` },
        { type: "external-link", label: "Start a pot like this", href: `${site}/pot/new` },
      ],
    },
  });
}
