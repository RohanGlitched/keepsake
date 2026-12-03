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
  const probe = new TransactionInstruction({ programId: ix.programId, keys: [], data: Buffer.alloc(0) });
  const out = await addExtraAccountMetasForExecute(giftConn(), probe, new PublicKey(hook), a.vault, new PublicKey(a.mint), a.destination, a.authority, a.amount);
  if (!out) throw new Error("This token's transfer hook couldn't be resolved, so the gift can't move yet. It is safe in its vault.");
  ix.keys.push(...out.keys);
  return ix;
}
