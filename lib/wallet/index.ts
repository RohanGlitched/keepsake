"use client";
// Wallets behind one interface. Recipients never need to sign to open (the gift's link key signs
// and the relayer pays), so a recipient wallet only has to say who it is. Senders and pot guests sign.
//
// Implementations today: "device" (a keypair kept in this browser, for practice mode) and
// "phantom" (browser extension or in-app browser). Planned: "privy" (email / Google embedded wallet),
// which slots in here without touching the pages.
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import bs58 from "bs58";

export type WalletKind = "device" | "phantom" | "privy";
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
