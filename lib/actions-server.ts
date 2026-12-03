import { potPricing } from "./potprice";
import "server-only";
import { PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { PotMeta } from "./store";
import { PRACTICE } from "./catalogue";
import { getPriceBook, priceIn } from "./market";
import { fiatForCountry, isFiat } from "./fiat";
import { rawToUi } from "./amount";
import { readGift, vaultBalance } from "./solana/relayer";
import { giftConn } from "./rpc";
import { programId } from "./solana/program";

/** The viewer's currency: ?cur=, else the country the request came from, else dollars. */
export function viewerFiat(req: Request): string {
  const q = (new URL(req.url).searchParams.get("cur") || "").toLowerCase();
  if (q && isFiat(q)) return q;
  const cc = req.headers.get("x-vercel-ip-country");
  return cc ? fiatForCountry(cc) : "usd";
}

export async function potNow(pot: PotMeta, fiat: string): Promise<PotNow> {
  const pr = await potPricing(pot);
  const p = pr.p;
  const [g, vault, book] = await Promise.all([readGift(pot.gift), vaultBalance(pot.gift, p.mint, p.program), getPriceBook()]);
  const ui = vault ? rawToUi(vault, p.decimals, pr.multiplier) : 0;
  const pu = priceIn(book, pr.mirrors, "usd");
  const pl = priceIn(book, pr.mirrors, fiat);
  const usd = pu != null ? ui * pu : null;
  return {
    pot, open: Boolean(g?.account), closed: g?.account?.potClosed ?? true, tokenUi: ui, usd, local: pl != null ? ui * pl : null, fiat,
    goalUsd: pot.goalUsd, pct: usd != null && pot.goalUsd ? Math.min(100, Math.round((usd / pot.goalUsd) * 100)) : null,
    guests: g?.account?.contributors ?? pot.chips.length, unlockTs: g?.account?.unlockTs ?? 0,
  };
}

export { potCard, usd0, type PotNow } from "./actions-card";
import type { PotNow } from "./actions-card";

/**
 * Checks that `signature` is a confirmed, successful Keepsake deposit by `account` into `gift`; returns the raw amount deposited (exact mode).
 * Waits up to ~8 s for the wallet's transaction to show up, then gives up.
 */
export async function verifyChip(signature: string, account: string, gift: string): Promise<{ raw: bigint; units: number } | null> {
  const conn = giftConn();
  // Cheap status polls first (about 8 s at most), so a made-up signature fails fast instead of holding a function for 20 s.
  let landed = false;
  for (let i = 0; i < 5 && !landed; i++) {
    const st = (await conn.getSignatureStatuses([signature], { searchTransactionHistory: false }).catch(() => null))?.value?.[0];
    if (st?.err) return null;
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) landed = true;
    else await new Promise((r) => setTimeout(r, 1600));
  }
  if (!landed) return null;
  let tx = null;
  for (let i = 0; i < 3 && !tx; i++) {
    tx = await conn.getParsedTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }).catch(() => null);
    if (!tx) await new Promise((r) => setTimeout(r, 1000));
  }
  if (!tx || tx.meta?.err) return null;
  const pid = programId().toBase58();
  // The compute-unit limit we put in the transaction, unique per build (see buildChip).
  let units = 0;
  for (const ix of tx.transaction.message.instructions) {
    if (ix.programId.toBase58() === "ComputeBudget111111111111111111111111111111" && "data" in ix) {
      const cb = Buffer.from(bs58.decode(ix.data));
      if (cb[0] === 2 && cb.length >= 5) units = cb.readUInt32LE(1);
    }
  }
  for (const ix of tx.transaction.message.instructions) {
    if (ix.programId.toBase58() !== pid || !("data" in ix) || !("accounts" in ix)) continue;
    const d = Buffer.from(bs58.decode(ix.data));
    if (d[0] !== 1 || d[1] !== 0 || d.length < 10) continue; // deposit, exact mode
    if (ix.accounts[0]?.toBase58() !== account || ix.accounts[1]?.toBase58() !== gift) continue;
    return { raw: d.readBigUInt64LE(2), units };
  }
  return null;
}

export const isPubkey = (s: unknown): s is string => {
  if (typeof s !== "string") return false;
  try { new PublicKey(s); return true; } catch { return false; }
};

// The name and note on a thanks link are signed, so a stranger can't put words on someone else's wall entry:
// the link we hand back from the chip-in step carries them with a MAC over slug|account|name|note|exp|units, where `units` is the
// random compute-unit limit of the very transaction we built for that wallet. A link someone else asked for (same public account)
// belongs to a different build, so it does not match the transaction the wallet really sent.
const macKey = () => `${process.env.ACTIONS_MAC_KEY || ""}|${process.env.ADMIN_TOKEN || ""}|${process.env.RELAYER_SECRET_KEY || ""}`;
const macOf = (slug: string, account: string, name: string, note: string, exp: number, units: number) =>
  createHmac("sha256", macKey()).update(JSON.stringify(["keepsake/thanks/v2", slug, account, name, note, exp, units])).digest("base64url");
export function signThanks(slug: string, account: string, name: string, note: string, units: number, ttlSec = 3600) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  return { name, note, exp: String(exp), t: macOf(slug, account, name, note, exp, units) };
}
/** True only for a name and note we signed for this slug and account, before they expire. */
export function thanksValid(slug: string, account: string, name: string, note: string, units: number, exp: string | null, t: string | null) {
  const e = Number(exp);
  if (!t || !Number.isFinite(e) || e < Date.now() / 1000) return false;
  const a = Buffer.from(macOf(slug, account, name, note, e, units)), b = Buffer.from(t);
  return a.length === b.length && timingSafeEqual(a, b);
}
