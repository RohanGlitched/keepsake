import { describe, expect, it, beforeEach, vi } from "vitest";
import { Keypair, PublicKey, TransactionInstruction } from "@solana/web3.js";
import { getExtraAccountMetaAddress } from "@solana/spl-token";

// Real @solana/spl-token (no mock of it): only the RPC is faked. The validation account is the same
// ExtraAccountMetaList layout the program's hook-test fixture installs.
const hookProgram = Keypair.generate().publicKey;
const extraAddr = Keypair.generate().publicKey;
let state: { transferHookProgram: string | null } = { transferHookProgram: null };
let validation: Buffer | null = null;

vi.mock("@/lib/rpc", () => ({
  giftConn: () => ({ getAccountInfo: async () => (validation ? { data: validation, owner: hookProgram, lamports: 1, executable: false } : null) }),
  readMints: async (m: string[]) => ({ [m[0]]: state }),
}));

import { withHookAccounts } from "@/lib/solana/hooks";

// discriminator + length(4 + 35 * n) + count + n * [kind 0 = fixed address, 32 bytes address, signer, writable]
function list(addr: PublicKey, writable: boolean) {
  const d = Buffer.alloc(8 + 4 + 4 + 35);
  Buffer.from([105, 37, 101, 197, 75, 251, 102, 26]).copy(d, 0);
  d.writeUInt32LE(4 + 35, 8);
  d.writeUInt32LE(1, 12);
  d[16] = 0;
  addr.toBuffer().copy(d, 17);
  d[49] = 0;
  d[50] = writable ? 1 : 0;
  return d;
}

const mk = () => new TransactionInstruction({ programId: Keypair.generate().publicKey, keys: [{ pubkey: Keypair.generate().publicKey, isSigner: false, isWritable: true }], data: Buffer.from([3]) });
const args = () => ({ mint: Keypair.generate().publicKey.toBase58(), vault: Keypair.generate().publicKey, destination: Keypair.generate().publicKey, authority: Keypair.generate().publicKey, amount: 5n });

describe("transfer hook accounts (real spl-token resolution)", () => {
  beforeEach(() => { state = { transferHookProgram: null }; validation = null; });
  it("adds nothing for a mint whose hook program is unset (SPYx, SPYon, PAXG today)", async () => {
    expect((await withHookAccounts(mk(), args())).keys).toHaveLength(1);
  });
  it("treats the all-zero address as unset", async () => {
    state = { transferHookProgram: "11111111111111111111111111111111" };
    expect((await withHookAccounts(mk(), args())).keys).toHaveLength(1);
  });
  it("adds nothing when the hook has no validation account", async () => {
    state = { transferHookProgram: hookProgram.toBase58() };
    expect((await withHookAccounts(mk(), args())).keys).toHaveLength(1);
  });
  it("appends [extra, hook program, validation state] after the program's own accounts", async () => {
    const a = args();
    state = { transferHookProgram: hookProgram.toBase58() };
    validation = list(extraAddr, true);
    const ix = await withHookAccounts(mk(), a);
    expect(ix.keys).toHaveLength(4);
    expect(ix.keys[1].pubkey.equals(extraAddr)).toBe(true);
    expect(ix.keys[1].isWritable).toBe(true);
    expect(ix.keys[2].pubkey.equals(hookProgram)).toBe(true);
    expect(ix.keys[3].pubkey.equals(getExtraAccountMetaAddress(new PublicKey(a.mint), hookProgram))).toBe(true);
  });
});
