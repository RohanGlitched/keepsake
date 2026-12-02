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
