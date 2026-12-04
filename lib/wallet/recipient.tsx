"use client";
// The one seam the pages use to learn who is receiving a gift. A recipient never signs to open
// (the link's key signs and the relayer pays), so all this has to produce is a public key.
//
// Three ways to get one, best first:
//   1. Privy: email or Google sign-in, a Solana embedded wallet made for them (needs NEXT_PUBLIC_PRIVY_APP_ID).
//   2. No sign-in: a fresh wallet kept on this device, with a recovery file they can download.
//   3. An address they paste (their own wallet, or an exchange deposit address).
//
// Mount <RecipientWalletProvider> once around the gift page, then call useRecipientWallet() anywhere below it.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { PublicKey } from "@solana/web3.js";
import { deviceWallet, recoveryFile, type GiftWallet } from "./index";

export const PRIVY_APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID || "";

type PrivyState = { ready: boolean; authenticated: boolean; address: string | null; email: string | null; login: (m: "email" | "google") => void; logout: () => Promise<void>; exportKey: (() => Promise<void>) | null };
const IDLE_PRIVY: PrivyState = { ready: false, authenticated: false, address: null, email: null, login: () => {}, logout: async () => {}, exportKey: null };

export type RecipientWallet = {
  /** True when email / Google sign-in is configured on this deployment. */
  privyEnabled: boolean;
  /** Privy has loaded (or is not in use). */
  ready: boolean;
  /** The wallet that will receive the gift, once one is chosen. */
  wallet: GiftWallet | null;
  signInWithEmail(): void;
  signInWithGoogle(): void;
  /** Which sign-in the person just tapped, until its sheet or the Google page is up. Drives the busy state. */
  signingIn: "email" | "google" | null;
  /** Start loading the sign-in code ahead of a tap. `intent` also mounts it (pointer over, focus, touch). */
  warm(intent?: boolean): void;
  /** No sign-in: make (or reuse) the wallet kept on this device. */
  useDeviceWallet(): GiftWallet;
  /** A pasted Solana address (own wallet or exchange deposit address). Throws a plain-English error if it is not valid. */
  useAddress(address: string): GiftWallet;
  /** Downloads a file that restores the device wallet. Null when the wallet is not a device wallet. */
  downloadRecovery(): boolean;
  /** Privy wallets: opens Privy's own export dialog. */
  exportPrivyKey(): Promise<void> | null;
  signOut(): Promise<void>;
};

const Ctx = createContext<RecipientWallet | null>(null);

// The Privy SDK is large, so it loads only where a recipient is about to sign in.
const PrivyBridge = dynamic(() => import("./privy-bridge"), { ssr: false });

export function RecipientWalletProvider({ children }: { children: ReactNode }) {
  const [privy, setPrivy] = useState<PrivyState>(IDLE_PRIVY);
  const [manual, setManual] = useState<GiftWallet | null>(null);
  // Privy (about 8 MB of script) is mounted only when the recipient taps a sign-in choice, or already has a Privy session on this device.
  const [wantPrivy, setWantPrivy] = useState(false);
  const [pending, setPending] = useState<"email" | "google" | null>(null);
  const [signingIn, setSigningIn] = useState<"email" | "google" | null>(null);
  useEffect(() => {
    try { if (PRIVY_APP_ID && Object.keys(localStorage).some((k) => k.startsWith("privy:"))) setWantPrivy(true); } catch { /* storage blocked: stays off until a tap */ }
  }, []);
  useEffect(() => {
    if (pending && privy.ready) {
      privy.login(pending); setPending(null);
      // The sheet (or Google's page) takes a moment to appear: keep the busy state a little longer, then release it.
      setTimeout(() => setSigningIn(null), 2500);
    }
  }, [pending, privy]);
  // A sign-in that never gets going (blocked network) must not leave the button stuck.
  useEffect(() => {
    if (!signingIn) return;
    const t = setTimeout(() => { setSigningIn(null); setPending(null); }, 30_000);
    return () => clearTimeout(t);
  }, [signingIn]);
  const warm = useCallback((intent?: boolean) => {
    if (!PRIVY_APP_ID) return;
    void import("./privy-bridge").catch(() => {});
    if (intent) setWantPrivy(true);
  }, []);
  // Returning from Google with a session: the busy state is over.
  useEffect(() => { if (privy.authenticated) setSigningIn(null); }, [privy.authenticated]);

  const privyWallet = useMemo<GiftWallet | null>(() => {
    if (!privy.authenticated || !privy.address) return null;
    return {
      kind: "privy",
      label: privy.email ? `Your account (${privy.email})` : "Your account",
      publicKey: new PublicKey(privy.address),
      signTransaction: async () => { throw new Error("Opening a gift doesn't need your signature."); },
    };
  }, [privy.authenticated, privy.address, privy.email]);

  const useDeviceWallet = useCallback(() => {
    const w = deviceWallet(true)!;
    setManual(w);
    return w;
  }, []);
  const useAddress = useCallback((address: string) => {
    let pk: PublicKey;
    try { pk = new PublicKey(address.trim()); } catch { throw new Error("That doesn't look like a Solana address. It is 32 to 44 letters and numbers."); }
    if (pk.toBase58() === "11111111111111111111111111111111") throw new Error("That address can't receive a gift.");
    const w: GiftWallet = { kind: "address", label: "Address you pasted", publicKey: pk, signTransaction: async () => { throw new Error("Opening a gift doesn't need your signature."); } };
    setManual(w);
    return w;
  }, []);

  const value = useMemo<RecipientWallet>(() => ({
    privyEnabled: Boolean(PRIVY_APP_ID),
    ready: !PRIVY_APP_ID || !wantPrivy || privy.ready,
    wallet: manual ?? privyWallet,
    signingIn,
    warm,
    signInWithEmail: () => { if (signingIn) return; setManual(null); setWantPrivy(true); setSigningIn("email"); setPending("email"); },
    signInWithGoogle: () => { if (signingIn) return; setManual(null); setWantPrivy(true); setSigningIn("google"); setPending("google"); },
    useDeviceWallet,
    useAddress,
    downloadRecovery: () => {
      const f = recoveryFile();
      if (!f) return false;
      const url = URL.createObjectURL(new Blob([f.text], { type: "text/plain" }));
      const a = document.createElement("a");
      a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return true;
    },
    exportPrivyKey: () => (privy.exportKey ? privy.exportKey() : null),
    signOut: async () => { setManual(null); await privy.logout(); },
  }), [privy, manual, privyWallet, useDeviceWallet, useAddress, signingIn, warm]);

  return (
    <Ctx.Provider value={value}>
      {PRIVY_APP_ID && wantPrivy ? <PrivyBridge appId={PRIVY_APP_ID} onState={setPrivy} /> : null}
      {children}
    </Ctx.Provider>
  );
}

export function useRecipientWallet(): RecipientWallet {
  const c = useContext(Ctx);
  if (!c) throw new Error("useRecipientWallet needs <RecipientWalletProvider> above it.");
  return c;
}
