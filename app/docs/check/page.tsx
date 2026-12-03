import type { Metadata } from "next";
import GuardBox from "../GuardBox";
import { DocHead } from "@/components/site/Ui";

export const metadata: Metadata = { title: "Check a token", description: "Paste a Solana token address and see whether Coingecko lists it as a real issuer token and which powers its issuer holds." };

export default function Check() {
  return (
    <>
      <DocHead title="Check a token" lede="Fake tokens copy real names for free. Paste any Solana token address and we tell you whether Coingecko lists it as a real issuer token, and which powers its issuer holds." />
      <GuardBox />
      <h2>What the check looks at</h2>
      <ul className="k-ul">
        <li><strong>Identity</strong>, from Coingecko: the issuer map must list this exact address for the asset.</li>
        <li><strong>Powers</strong>, read straight from Solana: whether the issuer can pause, freeze or move tokens.</li>
        <li><strong>Signals</strong>, from GeckoTerminal: verified flag and holder count.</li>
      </ul>
      <p>The same check runs before every gift is sent. A token that does not match is refused.</p>
    </>
  );
}
