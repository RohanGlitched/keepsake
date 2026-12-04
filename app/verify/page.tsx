import type { Metadata } from "next";
import { Suspense } from "react";
import VerifyForm from "./VerifyForm";
import { PROGRAM_ID, SQUADS_VAULT } from "@/lib/verify-client";

export const metadata: Metadata = {
  title: "Verify on devnet",
  description: "Check a Keepsake gift, pot or receipt yourself: your browser reads Solana devnet directly and recomputes the receipt hash.",
};

export default function VerifyPage() {
  return (
    <section style={{ padding: "40px 0 72px" }}>
      <div className="col stack" style={{ gap: 22 }}>
        <h1>Verify on devnet</h1>
        <p className="lede">Paste a gift link, a gift or pot address, or a receipt hash. Your browser asks a public Solana devnet node directly, so you do not have to trust our server.</p>
        <Suspense fallback={null}><VerifyForm /></Suspense>
        <div className="notice" style={{ display: "block" }}>
          <b>What gets checked.</b> The account belongs to the Keepsake program ({PROGRAM_ID.slice(0, 6)}…); its amount, token, unlock date and state; the vault&apos;s token balance; the receipt hash, recomputed in your browser; and that the program can only be upgraded by the Squads multisig vault ({SQUADS_VAULT.slice(0, 6)}…). Devnet is a practice network, so nothing here is real money.
        </div>
      </div>
    </section>
  );
}
