"use client";
import { Keypair, Message, PublicKey, Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { checkClaimMessage } from "./solana/verify";
import type { GiftWallet } from "./wallet";

export async function post<T>(url: string, data: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  const j = await r.json().catch(() => ({ error: "The server sent an unreadable reply." }));
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j as T;
}

const RELAYER = process.env.NEXT_PUBLIC_RELAYER_PUBKEY;

/** Prepare → check in this browser → sign with the link key → submit. Returns the tx signature. */
export async function claimWithKey(a: { gift: string; key: Keypair; recipient: PublicKey; action: "open" | "accept" }): Promise<string> {
  const prep = await post<{ message: string; relayer: string; mint: string; program: "token" | "token-2022"; claim: string }>("/api/claim/prepare", {
    gift: a.gift, recipient: a.recipient.toBase58(), action: a.action, claim: a.key.publicKey.toBase58(),
  });
  if (prep.claim !== a.key.publicKey.toBase58()) throw new Error("This link doesn't match the gift. Check you copied the whole link.");
  if (RELAYER && prep.relayer !== RELAYER) throw new Error("The server's fee wallet isn't the one this site publishes. Not signing.");
  const check = checkClaimMessage({
    messageB64: prep.message, claim: a.key.publicKey, recipient: a.recipient, mint: new PublicKey(prep.mint), program: prep.program,
    relayer: new PublicKey(RELAYER || prep.relayer), action: a.action,
  });
  if (!check.ok) throw new Error(`Not signing: ${check.reason}`);
  const bytes = Buffer.from(prep.message, "base64");
  const tx = Transaction.populate(Message.from(bytes));
  if (!tx.serializeMessage().equals(bytes)) throw new Error("Not signing: the message changed while reading it.");
  tx.partialSign(a.key);
  const sig = tx.signatures.find((s) => s.publicKey.equals(a.key.publicKey))?.signature;
  if (!sig) throw new Error("Couldn't sign with the link key.");
  const res = await post<{ signature: string }>("/api/claim/submit", {
    gift: a.gift, message: prep.message, signature: bs58.encode(sig), recipient: a.recipient.toBase58(), action: a.action,
  });
  return res.signature;
}

/** Sign a server-built, relayer-paid transaction with the connected wallet. */
export async function signServerTx(b64: string, wallet: GiftWallet): Promise<string> {
  const tx = Transaction.from(Buffer.from(b64, "base64"));
  const signed = await wallet.signTransaction(tx);
  return Buffer.from(signed.serialize({ requireAllSignatures: true })).toString("base64");
}

export type SavedGift = { gift: string; link: string; to: string; basket: string; usd: number; at: number; kind: "single" | "pot"; potSlug?: string; role: "sent" | "received" };
const SAVED = "keepsake.saved.v1";
export function saveGift(g: SavedGift) {
  try {
    const all = savedGifts().filter((x) => !(x.gift === g.gift && x.role === g.role));
    all.unshift(g);
    localStorage.setItem(SAVED, JSON.stringify(all.slice(0, 100)));
  } catch {}
}
export function savedGifts(): SavedGift[] {
  try { return JSON.parse(localStorage.getItem(SAVED) || "[]"); } catch { return []; }
}
