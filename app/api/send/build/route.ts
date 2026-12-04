import { PublicKey } from "@solana/web3.js";
import { choose } from "@/lib/choose";
import { guard } from "@/lib/guard";
import { basketById, PRACTICE } from "@/lib/catalogue";
import { basketFor } from "@/lib/eligibility";
import { countryName } from "@/lib/fiat";
import { getPriceBook, priceIn } from "@/lib/market";
import { buildCreate, floorOk, paced, practiceRaw, relayerConfigured, rentBudgetLeft, buildsPerIpOk, sponsoredAccountOk, isHouse, unopenedBySender, MAX_UNOPENED_PER_SENDER, MAX_SEAL_DAYS } from "@/lib/solana/relayer";
import { body, fail, ipKey, isB58, ok } from "@/lib/api";
import { rememberBuild, messageHash } from "@/lib/builds";
import { KIND_POT, KIND_SINGLE, FLAG_PASSPHRASE } from "@/lib/solana/program";

export const dynamic = "force-dynamic";

type In = { basket: string; usd: number; country: string; sender: string; claim: string; unlockTs?: number; protected?: boolean; kind?: "single" | "pot" };

// Builds the one transaction the sender signs: vault + create + (practice mint in place of the swap) + deposit.
// The relayer pays fees and rent and signs first; the sender's signature completes it.
export async function POST(req: Request) {
  const b = await body<In>(req);
  if (!b) return fail("Bad request");
  if (!relayerConfigured()) return fail("Sending is switched off on this server.", 503);
  if (!(await floorOk("create"))) return fail("New gifts are paused while the fee wallet is topped up. Opening gifts still works.", 503);
  if (!await paced(`send:${await ipKey()}`, 12, 10 * 60_000) || !await paced("send:all", 120, 10 * 60_000)) return fail("Too many gifts from here in a short time. Try again in a few minutes.", 429);
  if (!isB58(b.sender) || !isB58(b.claim)) return fail("Bad wallet or claim key");
  // The house wallets sign for practice tokens; they are never somebody's own account.
  if (isHouse(b.sender)) return fail("That address belongs to Keepsake's own fee wallet. Use your own wallet.", 403);
  if (!await buildsPerIpOk(await ipKey())) return fail("Too many gifts asked for from here today. Try again tomorrow.", 429);
  try { new PublicKey(b.sender); new PublicKey(b.claim); } catch { return fail("Bad wallet or claim key"); }
  const kind = b.kind === "pot" ? "pot" : "single";
  const basket = basketById(b.basket);
  if (!basket) return fail("Unknown basket");
  const country = (b.country || "IN").toUpperCase().slice(0, 2);
  const el = basketFor(basket, country, countryName(country));
  if (!el.ok && !el.swapTo) return fail(el.reason || "Not available");
  const eff = el.swapTo ? basketById(el.swapTo)! : basket;
  const usd = kind === "pot" ? 0 : Number(b.usd);
  if (kind === "single" && (!Number.isFinite(usd) || usd < 5 || usd > 100)) return fail("Gifts are $5 to $100 during the beta.");
  const now = Math.floor(Date.now() / 1000);
  const unlockTs = Math.max(0, Math.floor(Number(b.unlockTs) || 0));
  if (unlockTs && (unlockTs < now - 60 || unlockTs > now + MAX_SEAL_DAYS * 86400)) return fail("Pick a seal date between today and one year from now.");
  const p = PRACTICE[eff.id];
  if (!p) return fail("This box isn't available in practice mode yet.");

  const pick = await choose(eff.id, kind === "pot" ? 25 : usd, country);
  if (pick && !pick.receipt.chosen && pick.receipt.capUsd) return fail(`${pick.receipt.line} Nothing was wrapped.`, 409);
  if (!pick || !pick.receipt.chosen) return fail("There's no token we'd recommend for this gift right now, so nothing was wrapped. Try again in a minute.", 503);
  // The fake-token guard runs on the chosen token before anything is wrapped. A gift is only built for a token the
  // guard calls real; if the guard can't tell (Coingecko or Solana unreachable), nothing is wrapped.
  const chosenRow = pick.receipt.rows.find((r) => r.symbol === pick.receipt.chosen);
  if (chosenRow) {
    const g = await guard(chosenRow.mint).catch(() => null);
    if (!g || g.verdict !== "real") return fail(g ? `We stopped this gift: ${g.headline}. Nothing was wrapped.` : "We couldn't check the token against Coingecko right now, so nothing was wrapped. Try again in a minute.", g ? 422 : 503);
  }
  // Price the gift as the token the pick chose (PAXG for a US gold gift, not XAUt0), not as the practice mint's default.
  const pricedAs = pick.receipt.rows.find((r) => r.symbol === pick.receipt.chosen)?.cgId ?? p.mirrors;
  const book = await getPriceBook();
  const priceUsd = priceIn(book, pricedAs, "usd");
  if (kind === "single" && !priceUsd) return fail("Live prices are unavailable right now, so we can't size the gift. Try again in a minute.", 503);
  const { raw } = kind === "single" ? await practiceRaw(eff.id, usd, priceUsd!) : { raw: 0n };
  const receiptHash = Uint8Array.from(Buffer.from(pick.hash, "hex"));
  // The fee wallet fronts the rent of a Gift account and its vault (see rentPerGiftSol) until the gift opens. Cap what one wallet can leave locked, and what all callers can start in a day.
  const open = await unopenedBySender(b.sender);
  if (open != null && open >= MAX_UNOPENED_PER_SENDER) return fail(`This wallet already has ${open} unopened gifts. Wait for some to be opened or cancel one, then send again.`, 429);
  if (!await rentBudgetLeft()) return fail("Today's sponsored gifts are used up for everyone. Try again tomorrow; opening gifts still works.", 429);
  if (!await sponsoredAccountOk(b.sender)) return fail("Too many sponsored accounts were opened for this wallet today. Try again tomorrow.", 429);
  try {
    const built = await buildCreate({
      basket: eff.id, sender: b.sender, claim: b.claim, amountRaw: raw, kind: kind === "pot" ? KIND_POT : KIND_SINGLE,
      flags: b.protected ? FLAG_PASSPHRASE : 0, unlockTs, receiptHash,
    });
    await rememberBuild(built.gift, {
      basket: eff.id, requested: basket.id, usd, country, amountRaw: raw.toString(), receiptHash: pick.hash, sender: b.sender, kind, unlockTs, mirrors: pricedAs,
      symbol: pick.receipt.chosen ?? p.symbol, priceUsd: priceUsd ?? 0, msgHash: messageHash(built.tx),
    });
    return ok({ gift: built.gift, tx: built.tx, amountRaw: raw.toString(), practice: p.symbol, chosen: pick.receipt.chosen, receiptHash: pick.hash, pricedAs, swappedTo: el.swapTo ?? null });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Couldn't build the gift", 500);
  }
}
