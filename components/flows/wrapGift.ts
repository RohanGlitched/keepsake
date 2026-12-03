"use client";
// The wrap pipeline shared by /send and /try: key in the browser, server builds, wallet signs, server submits.
import QRCode from "qrcode";
import { claimKeypair, newSeed, protectSeed, seedToFragment } from "@/lib/crypto/claim-key";
import { sealNote } from "@/lib/crypto/seal";
import { post, saveGift, signServerTx } from "@/lib/client";
import type { GiftWallet } from "@/lib/wallet";

export type WrapInput = {
  wallet: GiftWallet;
  basket: string;
  usd: number;
  country: string;
  name: string;
  from?: string;
  message?: string;
  occasion: string;
  design: number;
  unlockTs: number;
  passphrase?: string;
  basketShort: string;
};
export type Wrapped = { gift: string; link: string; sig: string; proof: string; vault: string; receiptHash: string | null; qr: string; cardLink: string };
export type Step = "key" | "build" | "sign" | "seal";

export async function wrapGift(i: WrapInput, onStep: (s: Step) => void): Promise<Wrapped> {
  onStep("key");
  const s = newSeed();
  const derived = i.passphrase ? await protectSeed(s, i.passphrase) : s;
  const claim = claimKeypair(derived).publicKey.toBase58();
  const note = await sealNote(derived, { to: i.name, from: i.from || undefined, message: i.message || undefined, occasion: i.occasion });
  onStep("build");
  const built = await post<{ gift: string; tx: string; receiptHash: string | null }>("/api/send/build", {
    basket: i.basket, usd: Number(i.usd.toFixed(2)), country: i.country, sender: i.wallet.publicKey.toBase58(), claim, unlockTs: i.unlockTs, protected: Boolean(i.passphrase), kind: "single",
  });
  onStep("sign");
  const signed = await signServerTx(built.tx, i.wallet);
  onStep("seal");
  const sent = await post<{ signature: string; proof: string; vault: string }>("/api/send/submit", {
    gift: built.gift, tx: signed, occasion: i.occasion, design: i.design, note, recipientCountry: i.country, protected: Boolean(i.passphrase),
  });
  const link = `${location.origin}/g/${built.gift}#${seedToFragment(s)}`;
  const cardLink = `/card/${built.gift}#${seedToFragment(s)}`;
  const qr = await QRCode.toDataURL(link, { margin: 1, width: 360, color: { dark: "#0f1222", light: "#ffffff" } });
  saveGift({ gift: built.gift, link, to: i.name, basket: i.basket, usd: i.usd, at: Date.now(), kind: "single", role: "sent" });
  return { gift: built.gift, link, sig: sent.signature, proof: sent.proof, vault: sent.vault, receiptHash: built.receiptHash, qr, cardLink };
}

export const STEP_LABELS: Record<Step, string> = {
  key: "Making the gift's secret key in this browser",
  build: "Buying and packing the gift",
  sign: "Signing",
  seal: "Locking it away safely",
};
export const STEP_ORDER: Step[] = ["key", "build", "sign", "seal"];
