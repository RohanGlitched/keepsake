import { describe, expect, it, vi, beforeEach } from "vitest";
import { Keypair, PublicKey, TransactionInstruction } from "@solana/web3.js";

const hookProgram = Keypair.generate().publicKey;
const extra = [{ pubkey: Keypair.generate().publicKey, isSigner: false, isWritable: false }, { pubkey: hookProgram, isSigner: false, isWritable: false }];
let state: { transferHookProgram: string | null } = { transferHookProgram: null };

vi.mock("@/lib/rpc", () => ({ giftConn: () => ({}), readMints: async (m: string[]) => ({ [m[0]]: state }) }));
vi.mock("@solana/spl-token", () => ({
  addExtraAccountMetasForExecute: async (_c: unknown, ix: TransactionInstruction) => { ix.keys.push(...extra); return ix; },
}));

import { withHookAccounts } from "@/lib/solana/hooks";

const mk = () => new TransactionInstruction({ programId: Keypair.generate().publicKey, keys: [{ pubkey: Keypair.generate().publicKey, isSigner: false, isWritable: true }], data: Buffer.from([3]) });
const args = () => ({ mint: Keypair.generate().publicKey.toBase58(), vault: Keypair.generate().publicKey, destination: Keypair.generate().publicKey, authority: Keypair.generate().publicKey, amount: 5n });

describe("transfer hook accounts", () => {
  beforeEach(() => { state = { transferHookProgram: null }; });
  it("adds nothing for a mint whose hook program is unset (SPYx, SPYon, PAXG today)", async () => {
    const ix = mk();
    expect((await withHookAccounts(ix, args())).keys).toHaveLength(1);
  });
  it("treats the all-zero address as unset", async () => {
    state = { transferHookProgram: "11111111111111111111111111111111" };
    expect((await withHookAccounts(mk(), args())).keys).toHaveLength(1);
  });
  it("appends the hook's accounts after the program's own when an issuer sets one", async () => {
    state = { transferHookProgram: hookProgram.toBase58() };
    const ix = await withHookAccounts(mk(), args());
    expect(ix.keys).toHaveLength(3);
    expect(ix.keys[2].pubkey.equals(hookProgram)).toBe(true);
  });
});
void PublicKey;
