"use client";
// Loaded lazily by recipient.tsx. Mounts Privy and reports its state upward; renders nothing.
import { useEffect, useRef } from "react";
import { PrivyProvider, usePrivy, useLoginWithOAuth } from "@privy-io/react-auth";
import { useWallets, useExportWallet } from "@privy-io/react-auth/solana";

type State = { ready: boolean; authenticated: boolean; address: string | null; email: string | null; login: (m: "email" | "google") => void; logout: () => Promise<void>; exportKey: (() => Promise<void>) | null };

function Report({ onState }: { onState: (s: State) => void }) {
  const { ready, authenticated, login, logout, user } = usePrivy();
  const { wallets } = useWallets();
  const { exportWallet } = useExportWallet();
  const { initOAuth } = useLoginWithOAuth();
  const address = wallets[0]?.address ?? null;
  const email = user?.email?.address ?? null;
  // Privy hands back new function objects on every render, so keep them in a ref and report only when
  // a real value changes. Reporting on every render re-renders the provider and loops forever.
  const fns = useRef({ login, logout, exportWallet, initOAuth });
  fns.current = { login, logout, exportWallet, initOAuth };
  const cb = useRef(onState);
  cb.current = onState;
  useEffect(() => {
    cb.current({
      ready, authenticated, address, email,
      // Google goes straight to Google (no second "Google" button in a sheet); email opens Privy's own sheet.
      login: (m) => { if (m === "google") void fns.current.initOAuth({ provider: "google" }); else fns.current.login({ loginMethods: ["email"] }); },
      logout: async () => { await fns.current.logout(); },
      exportKey: address ? async () => { await fns.current.exportWallet({ address }); } : null,
    });
  }, [ready, authenticated, address, email]);
  return null;
}

export default function PrivyBridge({ appId, onState }: { appId: string; onState: (s: State) => void }) {
  return (
    <PrivyProvider
      appId={appId}
      config={{
        loginMethods: ["email", "google"],
        embeddedWallets: { solana: { createOnLogin: "users-without-wallets" } },
        // Email and Google only: no external wallets, no WalletConnect (it logged console warnings on every load).
        externalWallets: { disableAllExternalWallets: true, walletConnect: { enabled: false } },
        appearance: { walletChainType: "solana-only", showWalletLoginFirst: false, landingHeader: "Sign in to keep your gift" },
      }}
    >
      <Report onState={onState} />
    </PrivyProvider>
  );
}
