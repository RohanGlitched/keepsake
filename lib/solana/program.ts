// Instruction builders and decoders for the Keepsake escrow program.
// Account order mirrors program/README.md and program/tests/common/ix.rs exactly.
import { PublicKey, SystemProgram, TransactionInstruction, type AccountMeta } from "@solana/web3.js";

export const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const TOKEN_2022_PROGRAM_ID = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
export const ATA_PROGRAM_ID = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
export const COMPUTE_BUDGET_ID = new PublicKey("ComputeBudget111111111111111111111111111111");

export const PROGRAM_ID_DEVNET = "75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV";
export const programId = () => new PublicKey(process.env.NEXT_PUBLIC_KEEPSAKE_PROGRAM_ID || PROGRAM_ID_DEVNET);

export const KIND_SINGLE = 0;
export const KIND_POT = 1;
export const FLAG_PASSPHRASE = 2;
export const GIFT_SIZE = 232;
export const CHIP_SIZE = 128;

const enc = new TextEncoder();
const u64 = (v: bigint | number) => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(v), true);
  return b;
};
const i64 = (v: bigint | number) => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigInt64(0, BigInt(v), true);
  return b;
};
const cat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return Buffer.from(out);
};
const w = (pubkey: PublicKey, isSigner = false): AccountMeta => ({ pubkey, isSigner, isWritable: true });
const r = (pubkey: PublicKey, isSigner = false): AccountMeta => ({ pubkey, isSigner, isWritable: false });

export const tokenProgramOf = (p: "token" | "token-2022") => (p === "token-2022" ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID);

export const giftPda = (claim: PublicKey, pid = programId()) => PublicKey.findProgramAddressSync([enc.encode("gift"), claim.toBuffer()], pid);
export const chipPda = (gift: PublicKey, contributor: PublicKey, pid = programId()) =>
  PublicKey.findProgramAddressSync([enc.encode("chip"), gift.toBuffer(), contributor.toBuffer()], pid);
export const ata = (owner: PublicKey, mint: PublicKey, tokenProgram: PublicKey) =>
  PublicKey.findProgramAddressSync([owner.toBuffer(), tokenProgram.toBuffer(), mint.toBuffer()], ATA_PROGRAM_ID)[0];

export function createAtaIdempotent(funder: PublicKey, owner: PublicKey, mint: PublicKey, tokenProgram: PublicKey) {
  return new TransactionInstruction({
    programId: ATA_PROGRAM_ID,
    keys: [w(funder, true), w(ata(owner, mint, tokenProgram)), r(owner), r(mint), r(SystemProgram.programId), r(tokenProgram)],
    data: Buffer.from([1]),
  });
}

export function setComputeLimit(units: number) {
  const d = new Uint8Array(5);
  d[0] = 2;
  new DataView(d.buffer).setUint32(1, units, true);
  return new TransactionInstruction({ programId: COMPUTE_BUDGET_ID, keys: [], data: Buffer.from(d) });
}

/** 0 create */
export function ixCreate(a: { payer: PublicKey; sender: PublicKey; mint: PublicKey; tokenProgram: PublicKey; claim: PublicKey; kind: number; flags?: number; unlockTs?: number; receiptHash?: Uint8Array }) {
  const [gift, bump] = giftPda(a.claim);
  return new TransactionInstruction({
    programId: programId(),
    keys: [w(a.payer, true), r(a.sender, true), w(gift), r(a.mint), r(ata(gift, a.mint, a.tokenProgram)), r(SystemProgram.programId)],
    data: cat(Uint8Array.from([0, a.kind, a.flags ?? 0, bump]), a.claim.toBytes(), i64(a.unlockTs ?? 0), a.receiptHash ?? new Uint8Array(32)),
  });
}

/** 1 deposit */
export function ixDeposit(a: { contributor: PublicKey; gift: PublicKey; mint: PublicKey; tokenProgram: PublicKey; source: PublicKey; isPot: boolean; payer: PublicKey; exact?: bigint; deltaPre?: bigint }) {
  const pid = programId();
  const [chip, chipBump] = chipPda(a.gift, a.contributor);
  const [mode, v] = a.exact != null ? [0, a.exact] : [1, a.deltaPre ?? 0n];
  return new TransactionInstruction({
    programId: pid,
    keys: [
      r(a.contributor, true), w(a.gift), r(a.mint), w(a.source), w(ata(a.gift, a.mint, a.tokenProgram)), r(a.tokenProgram),
      a.isPot ? w(chip) : r(pid), a.isPot ? w(a.payer, true) : r(a.payer), r(SystemProgram.programId),
    ],
    data: cat(Uint8Array.from([1, mode]), u64(v), Uint8Array.from([a.isPot ? chipBump : 0])),
  });
}

/** 2 accept */
export function ixAccept(a: { claim: PublicKey; recipient: PublicKey }) {
  const [gift] = giftPda(a.claim);
  return new TransactionInstruction({ programId: programId(), keys: [r(a.claim, true), w(gift)], data: cat(Uint8Array.from([2]), a.recipient.toBytes()) });
}

/** 3 open (claim signs unless the gift was accepted) */
export function ixOpen(a: { claim: PublicKey; claimSigns: boolean; mint: PublicKey; tokenProgram: PublicKey; recipient: PublicKey; rentPayer: PublicKey }) {
  const [gift] = giftPda(a.claim);
  return new TransactionInstruction({
    programId: programId(),
    keys: [
      r(a.claim, a.claimSigns), w(gift), w(a.mint), w(ata(gift, a.mint, a.tokenProgram)), w(ata(a.recipient, a.mint, a.tokenProgram)),
      r(a.recipient), w(a.rentPayer), r(a.tokenProgram),
    ],
    data: Buffer.from([3]),
  });
}

/** 4 cancel */
export function ixCancel(a: { sender: PublicKey; gift: PublicKey; mint: PublicKey; tokenProgram: PublicKey; rentPayer: PublicKey }) {
  return new TransactionInstruction({
    programId: programId(),
    keys: [r(a.sender, true), w(a.gift), w(a.mint), w(ata(a.gift, a.mint, a.tokenProgram)), w(ata(a.sender, a.mint, a.tokenProgram)), w(a.rentPayer), r(a.tokenProgram)],
    data: Buffer.from([4]),
  });
}

/** 5 refund */
export function ixRefund(a: { gift: PublicKey; contributor: PublicKey; mint: PublicKey; tokenProgram: PublicKey; rentPayer: PublicKey }) {
  const [chip] = chipPda(a.gift, a.contributor);
  return new TransactionInstruction({
    programId: programId(),
    keys: [w(a.gift), w(chip), r(a.contributor), w(ata(a.contributor, a.mint, a.tokenProgram)), w(a.mint), w(ata(a.gift, a.mint, a.tokenProgram)), w(a.rentPayer), r(a.tokenProgram)],
    data: Buffer.from([5]),
  });
}

/** 6 close_pot */
export const ixClosePot = (a: { sender: PublicKey; gift: PublicKey }) =>
  new TransactionInstruction({ programId: programId(), keys: [r(a.sender, true), w(a.gift)], data: Buffer.from([6]) });

export type GiftAccount = {
  version: number; bump: number; kind: "single" | "pot"; status: "open" | "accepted" | "opened" | "cancelled" | "emptied";
  flags: number; potClosed: boolean; passphrase: boolean; tokenProgram: "token" | "token-2022";
  claimKey: string; sender: string; mint: string; recipient: string | null; rentPayer: string;
  unlockTs: number; createdTs: number; totalIn: string; contributors: number; receiptHash: string;
};

export function decodeGift(data: Uint8Array): GiftAccount {
  const b = Buffer.from(data);
  const key = (o: number) => new PublicKey(b.subarray(o, o + 32)).toBase58();
  const recipient = key(104);
  return {
    version: b[1], bump: b[2], kind: b[3] === 0 ? "single" : "pot",
    status: (["open", "accepted", "opened", "cancelled", "emptied"] as const)[b[4]] ?? "open",
    flags: b[5], potClosed: (b[5] & 1) === 1, passphrase: (b[5] & 2) === 2,
    tokenProgram: b[6] === 0 ? "token" : "token-2022",
    claimKey: key(8), sender: key(40), mint: key(72),
    recipient: recipient === "11111111111111111111111111111111" ? null : recipient,
    rentPayer: key(136),
    unlockTs: Number(b.readBigInt64LE(168)), createdTs: Number(b.readBigInt64LE(176)),
    totalIn: b.readBigUInt64LE(184).toString(), contributors: b.readUInt32LE(192),
    receiptHash: b.subarray(200, 232).toString("hex"),
  };
}

export type ChipAccount = { gift: string; contributor: string; rentPayer: string; amountIn: string; firstTs: number; chips: number; refunded: boolean };
export function decodeContribution(data: Uint8Array): ChipAccount {
  const b = Buffer.from(data);
  const key = (o: number) => new PublicKey(b.subarray(o, o + 32)).toBase58();
  return {
    refunded: b[2] === 1, gift: key(8), contributor: key(40), rentPayer: key(72),
    amountIn: b.readBigUInt64LE(104).toString(), firstTs: Number(b.readBigInt64LE(112)), chips: b.readUInt32LE(120),
  };
}

export const ERRORS: Record<number, string> = {
  6000: "InvalidInstruction", 6001: "InvalidAccountOwner", 6002: "InvalidGift", 6003: "InvalidMint", 6004: "InvalidTokenProgram",
  6005: "InvalidVault", 6006: "InvalidKind", 6007: "InvalidFlags", 6008: "UnlockTooFar", 6009: "MissingSigner", 6010: "NotSender",
  6011: "WrongClaimKey", 6012: "NotOpen", 6013: "AlreadyAccepted", 6014: "Sealed", 6015: "PotClosed", 6016: "NegativeDelta",
  6017: "ZeroDeposit", 6018: "WrongRecipient", 6019: "InvalidDestination", 6020: "WrongRentPayer", 6021: "NotCancelled",
  6022: "InvalidContribution", 6023: "NotAPot", 6024: "VaultNotEmpty", 6025: "NothingDeposited", 6026: "MintPaused",
  6027: "VaultFrozen", 6028: "GiftStillLive", 6029: "MathOverflow", 6030: "InvalidClaimKey", 6031: "InvalidPda",
  6032: "AlreadyInitialized", 6033: "NotSingle",
};

/** One plain sentence per failure (PLAYBOOK D2). */
export const PLAIN: Record<string, string> = {
  Sealed: "This gift is sealed until its date. You can accept it now and it opens itself on the day.",
  MintPaused: "The issuer has paused transfers of this token. Your gift is safe; try again later.",
  VaultFrozen: "The issuer has frozen this gift's vault. Your gift is still recorded; we'll show any change here.",
  AlreadyAccepted: "This gift was already accepted by someone, so it can't be cancelled or accepted again.",
  NotOpen: "This gift has already been opened or cancelled.",
  PotClosed: "The organiser closed this pot to new chip-ins.",
  WrongClaimKey: "This link doesn't match the gift. Check you copied the whole link.",
  WrongRecipient: "This gift was accepted by a different wallet.",
  NotSender: "Only the person who sent the gift can do that.",
  ZeroDeposit: "Nothing arrived in the vault, so the gift wasn't wrapped.",
  NegativeDelta: "Nothing arrived in the vault, so the gift wasn't wrapped.",
  UnlockTooFar: "A gift can be sealed for up to 20 years.",
};

export function explainError(logsOrMessage: string): string {
  const m = /custom program error: 0x([0-9a-f]+)/i.exec(logsOrMessage);
  if (m) {
    const code = parseInt(m[1], 16);
    const name = ERRORS[code];
    if (name && PLAIN[name]) return PLAIN[name];
    if (name) return `The gift program refused this (${name}).`;
  }
  if (/insufficient (funds|lamports)/i.test(logsOrMessage)) return "The fee wallet is low on SOL. We've paused new gifts until it's topped up.";
  if (/blockhash not found|block height exceeded/i.test(logsOrMessage)) return "The network took too long. Nothing was sent; try again.";
  if (/User rejected|rejected the request/i.test(logsOrMessage)) return "You cancelled the signature. Nothing was sent.";
  return "The network refused this transaction. Nothing was sent; try again in a moment.";
}

/** 7 sweep_empty (permissionless): closes a cancelled pot's emptied vault and gift, rent to the payer. */
export const ixSweepEmpty = (a: { gift: PublicKey; mint: PublicKey; tokenProgram: PublicKey; rentPayer: PublicKey }) =>
  new TransactionInstruction({
    programId: programId(),
    keys: [w(a.gift), w(a.mint), w(ata(a.gift, a.mint, a.tokenProgram)), w(a.rentPayer), r(a.tokenProgram)],
    data: Buffer.from([7]),
  });

/** 8 close_chip (permissionless): reclaims a Contribution's rent once its gift is gone. */
export const ixCloseChip = (a: { gift: PublicKey; contributor: PublicKey; rentPayer: PublicKey }) =>
  new TransactionInstruction({ programId: programId(), keys: [w(chipPda(a.gift, a.contributor)[0]), r(a.gift), w(a.rentPayer)], data: Buffer.from([8]) });
