import "server-only";
import { createHash } from "node:crypto";
import { Transaction } from "@solana/web3.js";
import { cacheGet, cacheSet } from "./cache";

// What the server decided when it built a create transaction, kept until the signed tx comes back.
export type Build = {
  basket: string; requested: string; usd: number; country: string; amountRaw: string; receiptHash: string; sender: string;
  kind: "single" | "pot"; unlockTs: number; mirrors: string; symbol: string; priceUsd: number;
  msgHash: string;
};
export const rememberBuild = async (gift: string, b: Build) => { await cacheSet("build", gift, b); };
export async function recallBuild(gift: string): Promise<Build | null> {
  const e = await cacheGet<Build>("build", gift, 15 * 60_000);
  return e && Date.now() - e.fetchedAt < 15 * 60_000 ? e.data : null;
}

/** Fingerprint of a transaction's message (the part the signers sign), hex. Signatures are not part of it. */
export function messageHash(txB64: string): string {
  return createHash("sha256").update(Transaction.from(Buffer.from(txB64, "base64")).serializeMessage()).digest("hex");
}
