"use client";
// Wallets behind one interface. Recipients never need to sign to open (the gift's link key signs
// and the relayer pays), so a recipient wallet only has to say who it is. Senders and pot guests sign.
//
// Implementations today: "device" (a keypair kept in this browser, for practice mode) and
// "phantom" (browser extension or in-app browser). Planned: "privy" (email / Google embedded wallet),
// which slots in here without touching the pages.
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import bs58 from "bs58";

export type WalletKind = "device" | "phantom" | "privy" | "address";
export interface GiftWallet {
  kind: WalletKind;
  label: string;
  publicKey: PublicKey;
  signTransaction(tx: Transaction): Promise<Transaction>;
}

const KEY = "keepsake.device-wallet.v1";

export function deviceWallet(create = true): GiftWallet | null {
  let kp: Keypair | null = null;
  try {
    const s = localStorage.getItem(KEY);
    if (s) kp = Keypair.fromSecretKey(bs58.decode(s));
    else if (create) {
      kp = Keypair.generate();
      localStorage.setItem(KEY, bs58.encode(kp.secretKey));
    }
  } catch {
    if (create) kp = Keypair.generate(); // private window: lives for this tab only
  }
  if (!kp) return null;
  const k = kp;
  return {
    kind: "device",
    label: "Practice wallet on this device",
    publicKey: k.publicKey,
    async signTransaction(tx) {
      tx.partialSign(k);
      return tx;
    },
  };
}

/** A text file that restores the device wallet elsewhere (import the key into Phantom, Solflare or Backpack). */
export function recoveryFile(): { name: string; text: string } | null {
  try {
    const s = localStorage.getItem(KEY);
    if (!s) return null;
    const kp = Keypair.fromSecretKey(bs58.decode(s));
    const text = [
      "Keepsake wallet recovery",
      "",
      "Keep this file private. Anyone who has it can move what is in this wallet.",
      "",
      `Address: ${kp.publicKey.toBase58()}`,
      `Private key (base58): ${s}`,
      "",
      "To use it elsewhere, open Phantom, Solflare or Backpack, choose Import private key, and paste the line above.",
      "This wallet was made on Solana devnet for practice gifts. Practice tokens have no market value.",
      "",
    ].join("\n");
    return { name: `keepsake-wallet-${kp.publicKey.toBase58().slice(0, 6)}.txt`, text };
  } catch {
    return null;
  }
}

export function forgetDeviceWallet() {
  try { localStorage.removeItem(KEY); } catch {}
}

type PhantomProvider = {
  isPhantom?: boolean;
  publicKey?: PublicKey | null;
  connect(opts?: { onlyIfTrusted?: boolean }): Promise<{ publicKey: PublicKey }>;
  signTransaction(tx: Transaction): Promise<Transaction>;
};
function phantomProvider(): PhantomProvider | null {
  const w = window as unknown as { phantom?: { solana?: PhantomProvider }; solana?: PhantomProvider };
  const p = w.phantom?.solana ?? w.solana;
  return p?.isPhantom ? p : null;
}
export const hasPhantom = () => typeof window !== "undefined" && phantomProvider() != null;

export async function phantomWallet(): Promise<GiftWallet> {
  const p = phantomProvider();
  if (!p) throw new Error("Phantom isn't installed in this browser. Use the practice wallet, or open this page in the Phantom app.");
  const { publicKey } = await p.connect();
  return {
    kind: "phantom",
    label: "Phantom",
    publicKey: new PublicKey(publicKey.toString()),
    signTransaction: (tx) => p.signTransaction(tx),
  };
}

export const short = (k: string | PublicKey) => {
  const s = typeof k === "string" ? k : k.toBase58();
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
};

/** A file the sender or organiser can keep: the claim link and what it opens. */
export function claimLinkFile(a: { link: string; what: string; to?: string }): { name: string; text: string } {
  return {
    name: "keepsake-gift-link.txt",
    text: ["Keepsake gift link", "", "Keep this private. Whoever has the full link (including the part after #) can open the gift.", "", `Gift: ${a.what}${a.to ? ` for ${a.to}` : ""}`, `Link: ${a.link}`, ""].join("\n"),
  };
}
export function downloadTextFile(f: { name: string; text: string }) {
  const url = URL.createObjectURL(new Blob([f.text], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
