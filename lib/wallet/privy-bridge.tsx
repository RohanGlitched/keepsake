"use client";
// Loaded lazily by recipient.tsx. Mounts Privy and reports its state upward; renders nothing.
import { useEffect } from "react";
import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { useWallets, useExportWallet } from "@privy-io/react-auth/solana";

type State = { ready: boolean; authenticated: boolean; address: string | null; email: string | null; login: (m: "email" | "google") => void; logout: () => Promise<void>; exportKey: (() => Promise<void>) | null };

function Report({ onState }: { onState: (s: State) => void }) {
  const { ready, authenticated, login, logout, user } = usePrivy();
  const { wallets } = useWallets();
  const { exportWallet } = useExportWallet();
  const address = wallets[0]?.address ?? null;
  const email = user?.email?.address ?? null;
  useEffect(() => {
    onState({
      ready, authenticated, address, email,
      login: (m) => login({ loginMethods: [m] }),
      logout: async () => { await logout(); },
      exportKey: address ? async () => { await exportWallet({ address }); } : null,
    });
  }, [ready, authenticated, address, email, login, logout, exportWallet, onState]);
  return null;
}

export default function PrivyBridge({ appId, onState }: { appId: string; onState: (s: State) => void }) {
  return (
    <PrivyProvider
      appId={appId}
      config={{
        loginMethods: ["email", "google"],
        embeddedWallets: { solana: { createOnLogin: "users-without-wallets" } },
        appearance: { walletChainType: "solana-only", showWalletLoginFirst: false },
      }}
    >
      <Report onState={onState} />
    </PrivyProvider>
  );
}
