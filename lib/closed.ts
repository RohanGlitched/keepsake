import "server-only";
import { PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { giftConn } from "./rpc";
import { programId } from "./solana/program";
import { store, type GiftMeta, type PotMeta, type Chip } from "./store";
import { listChips } from "./solana/relayer";

/**
 * A gift that is gone from the chain was opened or cancelled; the index only knows which if it saw the
 * transaction (a Blink or a Solana Pay cancel never reaches it). Ask the chain: the newest transaction
 * on the gift account that ran our open (3) or cancel (4) instruction tells us, and we record it.
 */
export async function resolveClosed(meta: GiftMeta): Promise<GiftMeta> {
  if (meta.openSig || meta.cancelSig) return meta;
  try {
    const conn = giftConn();
    const sigs = await conn.getSignaturesForAddress(new PublicKey(meta.address), { limit: 10 }, "confirmed");
    for (const s of sigs) {
      if (s.err) continue;
      const tx = await conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
      const msg = tx?.transaction.message;
      if (!msg) continue;
      const keys = msg.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses }).staticAccountKeys;
      for (const ix of msg.compiledInstructions) {
        if (!keys[ix.programIdIndex]?.equals(programId())) continue;
        const d = ix.data[0];
        if (d === 3 || d === 4) {
          const next = d === 3 ? { ...meta, openSig: s.signature } : { ...meta, cancelSig: s.signature };
          await store.putGift(next).catch(() => {});
          return next;
        }
      }
    }
  } catch {
    /* leave it as "gone": the chain was unreachable */
  }
  return meta;
}

/** A pot's wall including chip-ins that reached the chain without passing through us (Solana Pay, Blinks). */
export async function potWithChain(pot: PotMeta): Promise<PotMeta> {
  const onChain = await listChips(pot.gift);
  if (!onChain) return pot;
  const known = new Set(pot.chips.map((c) => c.contributor));
  const extra: Chip[] = onChain
    .filter((c) => !known.has(c.contributor))
    .map((c) => ({ contributor: c.contributor, name: "A guest", note: "", amountRaw: c.amountIn, usd: 0, ts: c.firstTs, sig: `chain:${c.contributor}` }));
  if (!extra.length) return pot;
  for (const c of extra) await store.addChip(pot.slug, c).catch(() => {});
  return { ...pot, chips: [...pot.chips, ...extra].sort((a, b) => a.ts - b.ts) };
}
