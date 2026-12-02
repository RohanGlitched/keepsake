// Instruction builders for the Keepsake escrow program (web3.js v1).
// Account order mirrors program/README.md and tests/common/ix.rs exactly.
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";

export const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const TOKEN_2022_PROGRAM = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
export const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

export const KIND_SINGLE = 0;
export const KIND_POT = 1;

const u64 = (v) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(v));
  return b;
};
const i64 = (v) => {
  const b = Buffer.alloc(8);
  b.writeBigInt64LE(BigInt(v));
  return b;
};
const w = (pubkey, isSigner = false) => ({ pubkey, isSigner, isWritable: true });
const r = (pubkey, isSigner = false) => ({ pubkey, isSigner, isWritable: false });

export const giftPda = (programId, claim) =>
  PublicKey.findProgramAddressSync([Buffer.from("gift"), claim.toBuffer()], programId);
export const chipPda = (programId, gift, contributor) =>
  PublicKey.findProgramAddressSync([Buffer.from("chip"), gift.toBuffer(), contributor.toBuffer()], programId);
export const ata = (owner, mint, tokenProgram) =>
  PublicKey.findProgramAddressSync([owner.toBuffer(), tokenProgram.toBuffer(), mint.toBuffer()], ATA_PROGRAM)[0];

export function createAtaIdempotent(funder, owner, mint, tokenProgram) {
  return new TransactionInstruction({
    programId: ATA_PROGRAM,
    keys: [w(funder, true), w(ata(owner, mint, tokenProgram)), r(owner), r(mint), r(SystemProgram.programId), r(tokenProgram)],
    data: Buffer.from([1]),
  });
}

/** 0 create */
export function create({ programId, payer, sender, mint, tokenProgram, claim, kind, flags = 0, unlockTs = 0, receiptHash }) {
  const [gift, bump] = giftPda(programId, claim);
  const data = Buffer.concat([
    Buffer.from([0, kind, flags, bump]),
    claim.toBuffer(),
    i64(unlockTs),
    Buffer.from(receiptHash ?? new Uint8Array(32)),
  ]);
  return new TransactionInstruction({
    programId,
    keys: [w(payer, true), r(sender, true), w(gift), r(mint), r(ata(gift, mint, tokenProgram)), r(SystemProgram.programId)],
    data,
  });
}

/** 1 deposit. mode: { exact: n } or { delta: preBalance } */
export function deposit({ programId, contributor, gift, mint, tokenProgram, source, isPot, payer, mode, hookAccounts = [] }) {
  const [chip, chipBump] = chipPda(programId, gift, contributor);
  const [m, v] = "exact" in mode ? [0, mode.exact] : [1, mode.delta];
  const data = Buffer.concat([Buffer.from([1, m]), u64(v), Buffer.from([isPot ? chipBump : 0])]);
  return new TransactionInstruction({
    programId,
    keys: [
      r(contributor, true),
      w(gift),
      r(mint),
      w(source),
      w(ata(gift, mint, tokenProgram)),
      r(tokenProgram),
      isPot ? w(chip) : r(programId),
      isPot ? w(payer, true) : r(payer),
      r(SystemProgram.programId),
      ...hookAccounts,
    ],
    data,
  });
}

/** 2 accept */
export function accept({ programId, claim, recipient }) {
  const [gift] = giftPda(programId, claim);
  return new TransactionInstruction({
    programId,
    keys: [r(claim, true), w(gift)],
    data: Buffer.concat([Buffer.from([2]), recipient.toBuffer()]),
  });
}

/** 3 open. claimSigns = true unless the gift was accepted. */
export function open({ programId, claim, claimSigns, mint, tokenProgram, recipient, rentPayer, hookAccounts = [] }) {
  const [gift] = giftPda(programId, claim);
  return new TransactionInstruction({
    programId,
    keys: [
      r(claim, claimSigns),
      w(gift),
      w(mint),
      w(ata(gift, mint, tokenProgram)),
      w(ata(recipient, mint, tokenProgram)),
      r(recipient),
      w(rentPayer),
      r(tokenProgram),
      ...hookAccounts,
    ],
    data: Buffer.from([3]),
  });
}

/** 4 cancel */
export function cancel({ programId, sender, gift, mint, tokenProgram, rentPayer }) {
  return new TransactionInstruction({
    programId,
    keys: [
      r(sender, true),
      w(gift),
      w(mint),
      w(ata(gift, mint, tokenProgram)),
      w(ata(sender, mint, tokenProgram)),
      w(rentPayer),
      r(tokenProgram),
    ],
    data: Buffer.from([4]),
  });
}

/** 5 refund */
export function refund({ programId, gift, contributor, mint, tokenProgram, rentPayer }) {
  const [chip] = chipPda(programId, gift, contributor);
  return new TransactionInstruction({
    programId,
    keys: [
      w(gift),
      w(chip),
      r(contributor),
      w(ata(contributor, mint, tokenProgram)),
      w(mint),
      w(ata(gift, mint, tokenProgram)),
      w(rentPayer),
      r(tokenProgram),
    ],
    data: Buffer.from([5]),
  });
}

/** 6 close_pot */
export function closePot({ programId, sender, gift }) {
  return new TransactionInstruction({ programId, keys: [r(sender, true), w(gift)], data: Buffer.from([6]) });
}

/** 7 sweep_empty */
export function sweepEmpty({ programId, gift, mint, tokenProgram, rentPayer }) {
  return new TransactionInstruction({
    programId,
    keys: [w(gift), w(mint), w(ata(gift, mint, tokenProgram)), w(rentPayer), r(tokenProgram)],
    data: Buffer.from([7]),
  });
}

/** 8 close_chip */
export function closeChip({ programId, gift, contributor, rentPayer }) {
  const [chip] = chipPda(programId, gift, contributor);
  return new TransactionInstruction({ programId, keys: [w(chip), r(gift), w(rentPayer)], data: Buffer.from([8]) });
}

/** Decodes a Gift account (232 bytes). */
export function decodeGift(data) {
  const b = Buffer.from(data);
  const key = (o) => new PublicKey(b.subarray(o, o + 32));
  return {
    version: b[1],
    bump: b[2],
    kind: b[3] === 0 ? "single" : "pot",
    status: ["open", "accepted", "opened", "cancelled", "emptied"][b[4]],
    flags: b[5],
    potClosed: (b[5] & 1) === 1,
    passphrase: (b[5] & 2) === 2,
    tokenProgram: b[6] === 0 ? "token" : "token-2022",
    claimKey: key(8),
    sender: key(40),
    mint: key(72),
    recipient: key(104),
    rentPayer: key(136),
    unlockTs: Number(b.readBigInt64LE(168)),
    createdTs: Number(b.readBigInt64LE(176)),
    totalIn: b.readBigUInt64LE(184),
    contributors: b.readUInt32LE(192),
    receiptHash: b.subarray(200, 232).toString("hex"),
  };
}

/** Decodes a Contribution account (128 bytes). */
export function decodeContribution(data) {
  const b = Buffer.from(data);
  const key = (o) => new PublicKey(b.subarray(o, o + 32));
  return {
    bump: b[1],
    refunded: b[2] === 1,
    gift: key(8),
    contributor: key(40),
    rentPayer: key(72),
    amountIn: b.readBigUInt64LE(104),
    firstTs: Number(b.readBigInt64LE(112)),
    chips: b.readUInt32LE(120),
  };
}

export const ERRORS = {
  6000: "InvalidInstruction",
  6001: "InvalidAccountOwner",
  6002: "InvalidGift",
  6003: "InvalidMint",
  6004: "InvalidTokenProgram",
  6005: "InvalidVault",
  6006: "InvalidKind",
  6007: "InvalidFlags",
  6008: "UnlockTooFar",
  6009: "MissingSigner",
  6010: "NotSender",
  6011: "WrongClaimKey",
  6012: "NotOpen",
  6013: "AlreadyAccepted",
  6014: "Sealed",
  6015: "PotClosed",
  6016: "NegativeDelta",
  6017: "ZeroDeposit",
  6018: "WrongRecipient",
  6019: "InvalidDestination",
  6020: "WrongRentPayer",
  6021: "NotCancelled",
  6022: "InvalidContribution",
  6023: "NotAPot",
  6024: "VaultNotEmpty",
  6025: "NothingDeposited",
  6026: "MintPaused",
  6027: "VaultFrozen",
  6028: "GiftStillLive",
  6029: "MathOverflow",
  6030: "InvalidClaimKey",
  6031: "InvalidPda",
  6032: "AlreadyInitialized",
  6033: "NotSingle",
};
