// Shared helpers for the devnet scripts: the HTTP API as a browser would use it, with fresh keypairs.
import { Connection, Keypair, Message, PublicKey, Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { claimKeypair } from "../lib/crypto/claim-key";
import { checkClaimMessage } from "../lib/solana/verify";
import { ata, tokenProgramOf } from "../lib/solana/program";
import { PRACTICE } from "../lib/catalogue";

export const BASE = (process.argv[2] || process.env.E2E_BASE || "https://keepsake-seven-nu.vercel.app").replace(/\/$/, "");
export const RPC = process.env.SOLANA_RPC_DEVNET || "https://api.devnet.solana.com";
export const conn = new Connection(RPC, "confirmed");
export const ex = (kind: "tx" | "address", id: string) => `https://explorer.solana.com/${kind}/${id}?cluster=devnet`;
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function api<T = any>(method: string, p: string, data?: unknown, expectFail = false): Promise<T & { _status: number }> {
  for (let i = 0; ; i++) {
    const r = await fetch(BASE + p, { method, headers: { "content-type": "application/json" }, body: data === undefined ? undefined : JSON.stringify(data) });
    const j: any = await r.json().catch(() => ({}));
    if (r.status === 429 && i < 3) { await sleep(4000); continue; }
    if (!r.ok && !expectFail) throw new Error(`${method} ${p} -> ${r.status}: ${j.error ?? JSON.stringify(j).slice(0, 200)}`);
    return { ...j, _status: r.status };
  }
}

export const sign = (b64: string, ...kps: Keypair[]) => {
  const tx = Transaction.from(Buffer.from(b64, "base64"));
  tx.partialSign(...kps);
  return tx.serialize({ requireAllSignatures: true }).toString("base64");
};

export async function tokenBalance(owner: string, basket: string) {
  const p = PRACTICE[basket];
  try {
    const b = await conn.getTokenAccountBalance(ata(new PublicKey(owner), new PublicKey(p.mint), tokenProgramOf(p.program)), "confirmed");
    return BigInt(b.value.amount);
  } catch { return 0n; }
}

/** The recipient's side, as the browser does it: prepare, check the message, sign with the link key, submit. */
export async function claim(giftAddr: string, key: Keypair, recipient: PublicKey, action: "open" | "accept") {
  const prep = await api("POST", "/api/claim/prepare", { gift: giftAddr, recipient: recipient.toBase58(), action, claim: key.publicKey.toBase58() });
  const check = checkClaimMessage({ messageB64: prep.message, claim: key.publicKey, recipient, mint: new PublicKey(prep.mint), program: prep.program, relayer: new PublicKey(prep.relayer), action });
  if (!check.ok) throw new Error(`the message failed the recipient's own check: ${check.reason}`);
  const tx = Transaction.populate(Message.from(Buffer.from(prep.message, "base64")));
  tx.partialSign(key);
  const sig = tx.signatures.find((s) => s.publicKey.equals(key.publicKey))!.signature!;
  const res = await api("POST", "/api/claim/submit", { gift: giftAddr, message: prep.message, signature: bs58.encode(sig), recipient: recipient.toBase58(), action });
  return res.signature as string;
}

export async function create(a: { basket: string; usd?: number; sender: Keypair; seed: Uint8Array; kind?: "single" | "pot"; unlockTs?: number; note?: any; pot?: any }) {
  const key = claimKeypair(a.seed);
  const b = await api("POST", "/api/send/build", { basket: a.basket, usd: a.usd ?? 0, country: "IN", sender: a.sender.publicKey.toBase58(), claim: key.publicKey.toBase58(), kind: a.kind ?? "single", unlockTs: a.unlockTs ?? 0 });
  const s = await api("POST", "/api/send/submit", { gift: b.gift, tx: sign(b.tx, a.sender), occasion: "just-because", design: 0, note: a.note ?? null, recipientCountry: "IN", pot: a.pot });
  return { gift: b.gift as string, key, createSig: s.signature as string, potSlug: s.potSlug as string | undefined, amountRaw: BigInt(b.amountRaw) };
}

