import type { Metadata } from "next";
import { programId } from "@/lib/solana/program";
import { explorer } from "@/lib/solana/relayer";
import counts from "@/docs/counts.json";
import { DocHead } from "@/components/site/Ui";

export const metadata: Metadata = { title: "The gift program", description: "The Solana program that holds a Keepsake gift: its accounts, instructions, tests and how to open a gift without us." };
export const revalidate = 600;

const INSTRUCTIONS: [string, string, string][] = [
  ["0", "create", "Makes the gift record and checks the vault, the token and the unlock date. The fee wallet pays the deposit."],
  ["1", "deposit", "Moves tokens from the sender, or a guest, into the vault, measuring what actually arrived."],
  ["2", "accept", "The claim key binds a recipient. Used for sealed gifts: accept now, open on the date."],
  ["3", "open", "Pays everything in the vault to the recipient and closes the gift. Needs the claim key, or a past date if accepted."],
  ["4", "cancel", "The sender takes an unaccepted gift back. For a pot, it starts refunds."],
  ["5", "refund", "Pays one guest their share of a cancelled pot. Anyone can run it."],
  ["6", "close_pot", "The organiser stops new chip-ins."],
  ["7", "sweep_empty", "Closes a gift whose vault an issuer has emptied. Anyone can run it."],
  ["8", "close_chip", "Closes a guest's chip-in record after the pot is opened, returning its deposit."],
];
const TESTS = [
  "SPL token gift opened with the claim key", "Token-2022 gift with the same extensions as xStocks", "Gold-style gift with a zero transfer fee",
  "Measured deposits, and a deposit that shrinks the vault", "Only the sender can fund a single gift", "Wrong claim key and missing signatures refused",
  "Sealed gift: accept, then open after the date", "Unlock more than 20 years out refused by the program (the server refuses seals over a year)", "Vault not owned by the gift refused",
  "Gift address pre-funded by an attacker still works", "Cancel before accept returns the tokens", "Pot with many guests, opened by the couple",
  "Cancelled pot refunds pro rata after a partial seizure", "Issuer drains part of a vault; the rest still opens; empty gifts close",
  "Paused token blocks moves, then resumes", "Transfer fee raised mid-gift; net accounting", "Transfer hook accounts passed through",
  "Real mainnet SPYx account, loaded as a fixture", "Real SPYon fixture", "Real PAXG fixture", "Real XAUt0 fixture", "Real USDC fixture",
  "A decoy vault is refused by every instruction", "Create refuses decoy and pre-funded vaults",
  "A gift re-created at a closed claim key cannot take a surviving vault",
];

export default function Program() {
  const pid = programId().toBase58();
  return (
    <>
      <DocHead title="The gift program" lede="A Solana program written in Rust with Pinocchio. One code path handles both token programs and every extension the real tokens use." />
      <dl className="k-kv">
        <dt>Program id (devnet)</dt><dd><a href={explorer("address", pid)} target="_blank" rel="noreferrer"><code>{pid}</code></a></dd>
        <dt>Upgrade authority</dt><dd>a 2-of-3 Squads multisig: vault <code>8LzguoJGTbNqY4dajvYucsDzUqvJkadByRzdgrK77pEH</code> of multisig <code>8nsh5BiJ2rkheYBRqVyUteQp81L7kH4NybKAgXbbkC8</code>. All three members are keys held by one developer. It can replace the program. <a href="/safety#upgrade">What that means</a>.</dd>
        <dt>Deployed binary (sha256)</dt><dd><code>300b4c1ea1c4acf0752623757fb0be897714625d9261d96d6fb9734a937f992e</code>, 47,656 bytes. The last upgrade was made through the Squads 2-of-3: two members approved it, then it was executed on 4 Dec 2026. The steps are in docs/UPGRADE-AND-VERIFY.md in the repo.</dd>
        <dt>Seal length</dt><dd>The program allows a seal up to 20 years. The app refuses a seal over 1 year, so every gift you can make here stays within a year.</dd>
        <dt>Mainnet</dt><dd>Not deployed. It needs a security review, separate upgrade signers and a time lock first.</dd>
        <dt>Audit</dt><dd>None. The tests below are ours.</dd>
      </dl>

      <h2>Accounts</h2>
      <ul className="k-ul">
        <li><strong>Gift</strong>, 232 bytes, at the address derived from <code>[&quot;gift&quot;, claim_key]</code>. Holds the sender, the token, the recipient once accepted, the unlock date, the total received and the receipt hash.</li>
        <li><strong>Vault</strong>: the gift&apos;s token account. Explorers show it as held by the gift, not by Keepsake.</li>
        <li><strong>Contribution</strong>, 128 bytes, at <code>[&quot;chip&quot;, gift, guest]</code>: one per pot guest, so refunds can be pro rata.</li>
      </ul>
      <h2>Instructions</h2>
      <table className="data-table">
        <thead><tr><th>#</th><th>Name</th><th>What it does</th></tr></thead>
        <tbody>{INSTRUCTIONS.map(([n, name, what]) => <tr key={n}><td data-label="#" className="tabular">{n}</td><td data-label="Name"><code>{name}</code></td><td data-label="">{what}</td></tr>)}</tbody>
      </table>
      <h2>Open a gift without us</h2>
      <p>The program does not need our servers. With the link key and an ordinary wallet keypair that holds a little SOL, anyone can open a gift with <code>scripts/open-gift.mjs</code> from the repository. It talks only to a Solana RPC node. A wallet app alone cannot do it.</p>
      <pre tabIndex={0}><code>{`claim = Keypair.fromSeed(base58decode(link_fragment))
gift  = PDA(["gift", claim.publicKey], ${pid.slice(0, 8)}…)
tx    = [ createAta(recipient, mint), open(claim, gift, vault, recipient_ata) ]
sign with claim + your wallet, send`}</code></pre>
      <h2>Tests: {counts.program.tests}, all passing</h2>
      <p>Run in LiteSVM against the compiled program, including real mainnet token accounts loaded as fixtures.</p>
      <details className="k-fold"><summary>List of the {counts.program.tests} tests</summary><div className="k-fold-body"><ul className="k-ul">{TESTS.map((t) => <li key={t}>{t}</li>)}</ul></div></details>
    </>
  );
}
