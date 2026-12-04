import { describe, expect, it } from "vitest";
import { Keypair, SystemProgram, Transaction, TransactionInstruction, PublicKey } from "@solana/web3.js";
import { createAtaIdempotent, ixOpen, ixAccept, setComputeLimit, tokenProgramOf, COMPUTE_BUDGET_ID } from "@/lib/solana/program";
import { checkClaimMessageStrict } from "@/lib/solana/verify";
import { mintAllowed } from "@/lib/solana/allow";
import { PRACTICE } from "@/lib/catalogue";

const relayer = Keypair.generate().publicKey;
const claim = Keypair.generate();
const recipient = Keypair.generate().publicKey;
const rentPayer = relayer;
const mint = new PublicKey(PRACTICE.sp500.mint);
const tp = tokenProgramOf("token-2022");

function msg(ixs: TransactionInstruction[]) {
  const tx = new Transaction();
  tx.feePayer = relayer;
  tx.recentBlockhash = "11111111111111111111111111111111";
  tx.add(...ixs);
  return tx.serializeMessage().toString("base64");
}
const input = (messageB64: string, over: Partial<Parameters<typeof checkClaimMessageStrict>[0]> = {}) => ({
  messageB64, claim: claim.publicKey, recipient, mint, program: "token-2022" as const, relayer, action: "open" as const, ...over,
});
const goodOpen = () => [setComputeLimit(200_000), createAtaIdempotent(relayer, recipient, mint, tp), ixOpen({ claim: claim.publicKey, claimSigns: true, mint, tokenProgram: tp, recipient, rentPayer })];

describe("server-side claim check (stateless claim)", () => {
  it("accepts exactly what the app builds for an open", () => {
    expect(checkClaimMessageStrict(input(msg(goodOpen())))).toEqual({ ok: true });
  });
  it("accepts an accept", () => {
    expect(checkClaimMessageStrict(input(msg([ixAccept({ claim: claim.publicKey, recipient })]), { action: "accept" }))).toEqual({ ok: true });
  });
  it("refuses a different recipient, so a stranger's prepare can't redirect the gift", () => {
    const other = Keypair.generate().publicKey;
    expect(checkClaimMessageStrict(input(msg(goodOpen()), { recipient: other })).ok).toBe(false);
  });
  it("refuses a message paid by someone else", () => {
    expect(checkClaimMessageStrict(input(msg(goodOpen()), { relayer: Keypair.generate().publicKey })).ok).toBe(false);
  });
  it("refuses an extra transfer riding along", () => {
    const sneaky = SystemProgram.transfer({ fromPubkey: relayer, toPubkey: recipient, lamports: 1000 });
    expect(checkClaimMessageStrict(input(msg([...goodOpen(), sneaky]))).ok).toBe(false);
  });
  it("refuses an open that appends the relayer as an extra writable signer (hook slot)", () => {
    const ixs = goodOpen();
    ixs[2].keys.push({ pubkey: relayer, isSigner: true, isWritable: true });
    expect(checkClaimMessageStrict(input(msg(ixs))).ok).toBe(false);
  });
  it("refuses a compute-price instruction that would burn the relayer's fees", () => {
    const price = new TransactionInstruction({ programId: COMPUTE_BUDGET_ID, keys: [], data: Buffer.from([3, 0, 0, 0, 0, 0, 0, 0, 1]) });
    expect(checkClaimMessageStrict(input(msg([price, ...goodOpen().slice(1)]))).ok).toBe(false);
  });
  it("refuses an account being created for another token", () => {
    const evil = Keypair.generate().publicKey;
    const ixs = [setComputeLimit(200_000), createAtaIdempotent(relayer, recipient, evil, tp), goodOpen()[2]];
    expect(checkClaimMessageStrict(input(msg(ixs))).ok).toBe(false);
  });
  it("refuses a message for a different link key", () => {
    expect(checkClaimMessageStrict(input(msg(goodOpen()), { claim: Keypair.generate().publicKey })).ok).toBe(false);
  });
});

describe("mint allowlist", () => {
  it("allows the practice mints and the catalogue's real mints, nothing else", () => {
    expect(mintAllowed(PRACTICE.gold.mint)).toBe(true);
    expect(mintAllowed("XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W")).toBe(true);
    expect(mintAllowed(Keypair.generate().publicKey.toBase58())).toBe(false);
  });
});
