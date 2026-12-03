// Runs in the recipient's browser before the claim key signs anything (SPEC 2.3 step 5).
// The server only ever receives one signature over one message, and the message fixes the recipient.
import { Message, PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { ata, ATA_PROGRAM_ID, COMPUTE_BUDGET_ID, giftPda, programId, tokenProgramOf } from "./program";

export type ClaimCheck = { ok: true } | { ok: false; reason: string };

export function checkClaimMessage(a: {
  messageB64: string; claim: PublicKey; recipient: PublicKey; mint: PublicKey; program: "token" | "token-2022"; relayer: PublicKey; action: "open" | "accept";
}): ClaimCheck {
  let msg: Message;
  try {
    msg = Message.from(Buffer.from(a.messageB64, "base64"));
  } catch {
    return { ok: false, reason: "The server sent something that isn't a Solana message." };
  }
  const keys = msg.accountKeys;
  if (!keys[0]?.equals(a.relayer)) return { ok: false, reason: "The fee payer isn't Keepsake's relayer." };
  const allowed = [COMPUTE_BUDGET_ID, ATA_PROGRAM_ID, programId()];
  const [gift] = giftPda(a.claim);
  const tp = tokenProgramOf(a.program);
  let sawMain = false;
  for (const ix of msg.instructions) {
    const pid = keys[ix.programIdIndex];
    if (!allowed.some((p) => p.equals(pid))) return { ok: false, reason: `Unexpected program ${pid.toBase58()}.` };
    if (!pid.equals(programId())) {
      if (pid.equals(ATA_PROGRAM_ID)) {
        const owner = keys[ix.accounts[2]];
        if (!owner.equals(a.recipient)) return { ok: false, reason: "An account is being created for someone else." };
      }
      continue;
    }
    const data = Buffer.from(bs58.decode(ix.data));
    const acc = ix.accounts.map((i) => keys[i]);
    if (a.action === "open") {
      if (data[0] !== 3) return { ok: false, reason: "The message isn't an open instruction." };
      if (!acc[1].equals(gift)) return { ok: false, reason: "The message targets a different gift." };
      if (!acc[4].equals(ata(a.recipient, a.mint, tp)) || !acc[5].equals(a.recipient)) return { ok: false, reason: "The gift would go to a different wallet." };
    } else {
      if (data[0] !== 2) return { ok: false, reason: "The message isn't an accept instruction." };
      if (!acc[1].equals(gift)) return { ok: false, reason: "The message targets a different gift." };
      if (!new PublicKey(data.subarray(1, 33)).equals(a.recipient)) return { ok: false, reason: "The gift would be bound to a different wallet." };
    }
    sawMain = true;
  }
  if (!sawMain) return { ok: false, reason: "The message has no gift instruction." };
  return { ok: true };
}

/**
 * The server runs the same check the browser does before it co-signs, so it never needs to remember
 * what it prepared: whatever the link's key signed is acceptable only if it is exactly an open or an
 * accept for this gift and this recipient, paid by the relayer, with nothing else in it.
 */
export function checkClaimMessageStrict(a: Parameters<typeof checkClaimMessage>[0]): ClaimCheck {
  const base = checkClaimMessage(a);
  if (!base.ok) return base;
  const msg = Message.from(Buffer.from(a.messageB64, "base64"));
  const keys = msg.accountKeys;
  if (msg.header.numRequiredSignatures !== 2) return { ok: false, reason: "The message needs the wrong signatures." };
  if (!keys[1]?.equals(a.claim)) return { ok: false, reason: "The message isn't signed by this gift's link key." };
  let main = 0;
  for (const ix of msg.instructions) {
    const pid = keys[ix.programIdIndex];
    const data = Buffer.from(bs58.decode(ix.data));
    if (pid.equals(COMPUTE_BUDGET_ID)) {
      if (data[0] !== 2 || data.length !== 5 || data.readUInt32LE(1) > 400_000) return { ok: false, reason: "The message sets fees we don't allow." };
    } else if (pid.equals(ATA_PROGRAM_ID)) {
      if (data[0] !== 1 || !keys[ix.accounts[3]]?.equals(a.mint)) return { ok: false, reason: "The message creates an account for another token." };
    } else main++;
  }
  if (main !== 1) return { ok: false, reason: "The message must hold exactly one gift instruction." };
  return { ok: true };
}
