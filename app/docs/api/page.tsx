import type { Metadata } from "next";
import { DocHead } from "@/components/site/Ui";

export const metadata: Metadata = { title: "Actions and API", description: "Solana Actions (Blinks), Solana Pay and the JSON endpoints behind Keepsake." };
export const revalidate = 3600;

export default function Api() {
  return (
    <>
      <DocHead title="Actions and API" lede="A pot can take a chip-in from any Solana wallet through a Blink or a Solana Pay QR. Behind the site are plain JSON endpoints." />

      <h2>Solana Actions</h2>
      <p>These follow the Solana Actions spec: CORS on every route, an action version header and the devnet chain id on every response, errors included.</p>
      <table className="data-table">
        <thead><tr><th>Route</th><th>What it does</th></tr></thead>
        <tbody>
          {[
            ["GET, POST /api/actions/pot/{slug}", "The pot card and its chip-in buttons. POST returns a devnet chip-in transaction for the wallet to sign."],
            ["POST /api/actions/pot/{slug}/thanks", "Chained after a chip-in: checks the signature on chain, writes the wall, answers with a thank-you card."],
            ["GET /api/actions/pot/{slug}/pay", "Data for a Solana Pay QR, so a guest can scan from another phone."],
            ["GET, POST /api/actions/gift/{id}", "A sealed gift card. Only the sender can top up or cancel, checked by us and by the program."],
            ["GET /actions.json", "Maps pot and gift links on the site to the routes above."],
          ].map(([e, w]) => <tr key={e}><td data-label=""><code>{e}</code></td><td data-label="">{w}</td></tr>)}
        </tbody>
      </table>
      <div className="notice"><span><b>Practice mode.</b> A chip-in moves practice tokens that a faucet mints in the same transaction, sized from the live price of the real token. No real money moves.</span></div>

      <h2>JSON endpoints</h2>
      <p>Transactions come back unsigned or partly signed by the fee wallet. Your wallet adds its signature. We only relay transactions we built, to an allowlisted set of programs.</p>
      <table className="data-table">
        <thead><tr><th>Endpoint</th><th>What it does</th></tr></thead>
        <tbody>
          {[
            ["GET /api/quote?basket&usd&country", "Live pick, fees and what they will see, in two currencies"],
            ["POST /api/send/build, /api/send/submit", "Build a gift for the sender to sign, then relay it"],
            ["POST /api/practice/gift", "Try it without a wallet: a practice gift made by Keepsake's own practice wallet"],
            ["POST /api/claim/prepare, /api/claim/submit", "Build the open transaction; the browser checks and signs it with the claim key"],
            ["GET, POST /api/gift/{address}", "A gift's chain state; release a sealed gift on its date; cancel"],
            ["GET, POST /api/pot/{slug}", "A pot's total and wall; build and relay a chip-in; the organiser's cancel"],
            ["GET /api/guard?mint=", "The token check"],
            ["GET /api/health", "Fee wallet balance against each floor"],
          ].map(([e, w]) => <tr key={e}><td data-label=""><code>{e}</code></td><td data-label="">{w}</td></tr>)}
        </tbody>
      </table>
      <h2>Try one</h2>
      <pre tabIndex={0}><code>{`curl -s https://keepsake-seven-nu.vercel.app/actions.json
curl -s "https://keepsake-seven-nu.vercel.app/api/guard?mint=XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W"`}</code></pre>
    </>
  );
}
