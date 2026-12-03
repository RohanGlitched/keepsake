import type { Metadata } from "next";
import { DocHead } from "@/components/site/Ui";

export const metadata: Metadata = { title: "Glossary", description: "Every technical word Keepsake uses, in plain English." };

const TERMS: [string, string][] = [
  ["Token", "A record on a blockchain that says who owns a unit of something. Here, units of a stock fund, gold, Bitcoin or a currency."],
  ["Tokenized stock", "A token made by a company that holds the real share and tracks its price. It is not the share and has no voting rights."],
  ["Solana", "The public blockchain where Keepsake gifts live. Transactions settle in seconds for a fraction of a cent."],
  ["Wallet", "An app or key that holds tokens. In practice mode, the browser makes one for the person opening a gift."],
  ["Mint", "The address that defines a token. Two tokens can share a name and have different mints. Only one is real."],
  ["Claim key", "The secret in a gift link after the # sign. Whoever holds it can open the gift. It is made in the sender's browser and never sent to us."],
  ["Vault", "The account that holds a gift's tokens until it is opened. It belongs to the gift program, not to Keepsake."],
  ["Issuer", "The company that makes a token. Issuers keep some powers, like pausing transfers."],
  ["Receipt", "The record of why a token was chosen, with every number. Its fingerprint (a hash) is stored in the gift."],
  ["Devnet", "Solana's public test network. The same software, with worthless tokens."],
  ["Fee wallet", "Keepsake's wallet that pays network fees so the person opening a gift needs none."],
  ["Blink", "A link that turns into a button inside a wallet or social feed. A pot's Blink lets a guest chip in without leaving the page they are on."],
];

export default function Glossary() {
  return (
    <>
      <DocHead title="Glossary" lede="The technical words stay out of the way on the site. When they do appear, this is what they mean." />
      <dl className="k-kv" style={{ gridTemplateColumns: "190px minmax(0,1fr)" }}>
        {TERMS.flatMap(([t, d]) => [<dt key={t}>{t}</dt>, <dd key={t + "d"}>{d}</dd>])}
      </dl>
    </>
  );
}
