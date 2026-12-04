import "server-only";
import type { Sealed } from "../crypto/seal";
import type { Receipt } from "../choose";
import { localStore } from "./local";
import { firestoreStore } from "./firestore";
import { firestoreOn } from "./fs";

// Off-chain index. The chain is the source of truth; every read is re-checked against RPC.
// One interface, two backends: Firestore (keepsake_* collections) and local JSON files.

export type GiftMeta = {
  address: string; // Gift PDA
  cluster: "devnet" | "mainnet-beta";
  kind: "single" | "pot";
  basket: string;
  symbol: string;
  mint: string;
  program: "token" | "token-2022";
  decimals: number;
  mirrors: string; // Coingecko id that prices it
  amountRaw: string;
  usdAtGift: number;
  createdTs: number;
  unlockTs: number;
  sender: string;
  recipientCountry: string;
  occasion: string;
  design: number;
  protected: boolean;
  note: Sealed | null; // AES-GCM ciphertext; we can't read it
  receiptHash: string;
  createSig: string;
  openSig?: string;
  openedBy?: string;
  cancelSig?: string;
  potSlug?: string;
  demo?: boolean;
  /** Practice gifts: the real token the practice token stands in for and is priced as (the vault holds `symbol`/`mint`, the practice token). */
  pricedAs?: { symbol: string; name?: string; mint: string; cgId: string };
  /** Made by "Try it without a wallet": the house wallet is the sender, so it can't be cancelled. */
  practice?: boolean;
  /** Found on chain with no record (a lost write); the keeper adopted it so it gets watched. */
  reconciled?: boolean;
};

export type Chip = { contributor: string; name: string; note: string; amountRaw: string; usd: number; ts: number; sig: string; country?: string; practice?: boolean };
export type PotMeta = {
  slug: string;
  gift: string;
  names: string;
  occasion: string;
  dateIso: string;
  basket: string;
  goalUsd: number | null;
  listed: boolean;
  organiser: string;
  createdTs: number;
  chips: Chip[];
  demo?: boolean;
};

export interface Store {
  getGift(address: string): Promise<GiftMeta | null>;
  putGift(g: GiftMeta): Promise<void>;
  listGifts(filter?: { sender?: string; limit?: number }): Promise<GiftMeta[]>;
  /** Gifts the keeper still has to watch (not yet finished on chain), any age, in address order. `after` is an exclusive cursor. */
  listLiveGifts(limit?: number, after?: string): Promise<GiftMeta[]>;
  /** How many gifts are still live (null when the store can't say). */
  countLive(): Promise<number | null>;
  /** The keeper calls this once a gift is gone from chain and has nothing left to clean up. */
  markGiftDone(address: string): Promise<void>;
  getPot(slug: string): Promise<PotMeta | null>;
  /** Create-only: false when a pot already exists at this slug. A pot is never overwritten. */
  putPot(p: PotMeta): Promise<boolean>;
  addChip(slug: string, c: Chip): Promise<PotMeta | null>;
  listPots(limit?: number): Promise<PotMeta[]>;
  getReceipt(hash: string): Promise<Receipt | null>;
  putReceipt(hash: string, r: Receipt): Promise<void>;
}

// Firestore on Vercel (keyless, via workload identity); local JSON files on a laptop unless STORE_DRIVER=firestore.
export const store: Store = firestoreOn() ? firestoreStore : localStore;
