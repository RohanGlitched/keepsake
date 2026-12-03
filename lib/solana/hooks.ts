import "server-only";
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { addExtraAccountMetasForExecute } from "@solana/spl-token";
import { giftConn, readMints } from "../rpc";

/**
 * Token-2022 mints can name a transfer-hook program. When one is set, every transfer out of a vault has to
 * carry the hook's extra accounts, or the issuer's program rejects it. The gift program forwards whatever
 * accounts follow its own, so the app resolves them (from the mint's ExtraAccountMetaList) and appends them.
 * The mints we target today (SPYx, SPYon, PAXG) carry the hook extension with no program set, so this adds
 * nothing for them; the day an issuer sets one, open, cancel and refund keep working.
 */
export async function withHookAccounts<T extends TransactionInstruction>(
  ix: T,
  a: { mint: string; vault: PublicKey; destination: PublicKey; authority: PublicKey; amount: bigint },
): Promise<T> {
  const st = (await readMints([a.mint], giftConn(), 300))[a.mint];
  const hook = st?.transferHookProgram;
  if (!hook || hook === "11111111111111111111111111111111") return ix;
  // spl-token resolves the extras against a probe that must already hold the four transfer accounts, and it
  // appends [extras..., hook program, validation state] to the probe. We keep only what it appended.
  const mint = new PublicKey(a.mint);
  const base = [a.vault, mint, a.destination, a.authority].map((pubkey) => ({ pubkey, isSigner: false, isWritable: false }));
  const probe = new TransactionInstruction({ programId: ix.programId, keys: [...base], data: Buffer.alloc(0) });
  await addExtraAccountMetasForExecute(giftConn(), probe, new PublicKey(hook), a.vault, mint, a.destination, a.authority, a.amount);
  // No validation account on chain means the hook asks for nothing extra.
  ix.keys.push(...probe.keys.slice(base.length));
  return ix;
}
