import "server-only";
import { PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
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
  const p = PRACTICE[pot.basket];
  const [g, vault, book] = await Promise.all([readGift(pot.gift), vaultBalance(pot.gift, p.mint, p.program), getPriceBook()]);
  const ui = vault ? rawToUi(vault, p.decimals, p.multiplier) : 0;
  const pu = priceIn(book, p.mirrors, "usd");
  const pl = priceIn(book, p.mirrors, fiat);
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
 * Waits up to ~20 s for the wallet's transaction to show up.
 */
export async function verifyChip(signature: string, account: string, gift: string): Promise<{ raw: bigint } | null> {
  const conn = giftConn();
  let tx = null;
  for (let i = 0; i < 12 && !tx; i++) {
    tx = await conn.getParsedTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }).catch(() => null);
    if (!tx) await new Promise((r) => setTimeout(r, 1700));
  }
  if (!tx || tx.meta?.err) return null;
  const pid = programId().toBase58();
  for (const ix of tx.transaction.message.instructions) {
    if (ix.programId.toBase58() !== pid || !("data" in ix) || !("accounts" in ix)) continue;
    const d = Buffer.from(bs58.decode(ix.data));
    if (d[0] !== 1 || d[1] !== 0 || d.length < 10) continue; // deposit, exact mode
    if (ix.accounts[0]?.toBase58() !== account || ix.accounts[1]?.toBase58() !== gift) continue;
    return { raw: d.readBigUInt64LE(2) };
  }
  return null;
}

export const isPubkey = (s: unknown): s is string => {
  if (typeof s !== "string") return false;
  try { new PublicKey(s); return true; } catch { return false; }
};
