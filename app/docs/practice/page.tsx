import type { Metadata } from "next";
import { BASKETS, PRACTICE } from "@/lib/catalogue";
import { explorer } from "@/lib/solana/relayer";
import { DocHead } from "@/components/site/Ui";

export const metadata: Metadata = { title: "Practice mode", description: "What is real in Keepsake today and what is a stand-in." };
export const revalidate = 3600;

export default function Practice() {
  return (
    <>
      <DocHead title="Practice mode" lede="Keepsake runs on Solana devnet, a public test network. Every gift is a real transaction through the real gift program, but the tokens have no market value." />
      <h2>What is real</h2>
      <ul className="k-ul">
        <li>The gift program, the vault, the date lock, the cancel and refund rules.</li>
        <li>The prices, history and currencies, live from Coingecko.</li>
        <li>The token choice and its receipt, measured against live mainnet markets. Mainnet is read only.</li>
      </ul>
      <p>Practice money on Solana devnet. The same program and flow run on mainnet with real tokens. Keepsake stays on devnet for this hackathon.</p>
      <h2>What is a stand-in</h2>
      <ul className="k-ul">
        <li><strong>The tokens.</strong> Each practice token carries the same powers as the real token it stands for, and is priced off that token&apos;s live Coingecko price.</li>
        <li><strong>The purchase.</strong> Where the live product would buy the token through Jupiter, practice mode mints the matching practice token in the same transaction. No money is charged and no postage is taken.</li>
        <li><strong>The recipient&apos;s wallet.</strong> Made through a Google or email sign-in (Privy), or, if the person skips sign-in, a key kept on their phone. Fine for test tokens and nothing else.</li>
      </ul>
      <h2>Two things worth knowing</h2>
      <ul className="k-ul">
        <li><strong>Gold.</strong> The gold practice token (pXAU) is a Token-2022 mint with a permanent delegate, the same shape as PAXG, and is priced off Tether Gold (XAUt0). XAUt0 itself is a plain SPL token with a freeze authority, so pXAU shows PAXG&apos;s issuer powers, not XAUt0&apos;s.</li>
        <li><strong>Token metadata.</strong> The on-chain metadata link of the practice tokens points at a retired project URL and cannot be updated. Use the table below, not that link, to find each token.</li>
      </ul>
      <table className="data-table">
        <thead><tr><th>Basket</th><th>Practice token</th><th>Priced off</th><th>Program</th></tr></thead>
        <tbody>
          {BASKETS.map((b) => {
            const p = PRACTICE[b.id];
            return p ? (
              <tr key={b.id}>
                <td data-label="">{b.plain}</td>
                <td data-label="Practice token"><a href={explorer("address", p.mint)} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 44, minWidth: 44 }}>{p.symbol}</a></td>
                <td data-label="Priced off"><code>{p.mirrors}</code></td>
                <td data-label="Program">{p.program === "token-2022" ? "Token-2022" : "SPL Token"}</td>
              </tr>
            ) : null;
          })}
        </tbody>
      </table>
    </>
  );
}
