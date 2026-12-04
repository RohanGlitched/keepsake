import type { Metadata } from "next";
import Link from "next/link";
import counts from "@/docs/counts.json";
import { DocHead } from "@/components/site/Ui";

export const metadata: Metadata = { title: "Limits", description: "What is not finished, not guaranteed or not allowed in Keepsake today." };

export default function Limits() {
  return (
    <>
      <DocHead title="Limits" lede="A short, honest list of what Keepsake does not do yet, so nothing on the site surprises you." />
      <ul className="k-ul">
        <li><strong>Currencies.</strong> 73 currencies priced, 44 with Coingecko history, 29 shown as the dollar series at today's rate. The daily history refreshes once a day and the latest point is the live price (refreshed about every 2 minutes); &apos;given on&apos; is the same day in every currency.</li>
        <li><strong>Seal length.</strong> The program allows seals up to 20 years. The app refuses anything over 1 year.</li>
        <li><strong>Program upgrades.</strong> The deployed program (sha256 <code>300b4c1ea1c4acf0752623757fb0be897714625d9261d96d6fb9734a937f992e</code>) was last upgraded through the Squads 2-of-3 multisig, but all three members are one developer&apos;s keys. <a href="/safety#upgrade">What that means</a>.</li>
        <li><strong>Practice only.</strong> The gift program is on devnet. Mainnet needs a security review, separate upgrade signers and a time lock first.</li>
        <li><strong>Sign-in is offered, and it is optional.</strong> The person opening a gift can sign in with Google or email, which makes a practice wallet for them through Privy, or skip sign-in and keep the wallet on that phone (or use Phantom set to devnet). A wallet kept on the phone is gone if the browser data is cleared, so open and use practice gifts the same day. We have tested the skip path end to end, and the sign-in path less. <Link href="/safety">More on custody</Link>.</li>
        <li><strong>The sender needs a Solana wallet.</strong> The person who gives is the more technical side today. The person who receives is the one we have made simple.</li>
        <li><strong>Sealed gifts open when something presses Open.</strong> After the date, the recipient or a keeper can release an accepted gift. The keeper runs as a scheduled job and is not a guarantee of the minute.</li>
        <li><strong>Cancel until accepted.</strong> A sender can take back a gift until the person accepts it, even a sealed one. The date lock stops opening early, not cancelling.</li>
        <li><strong>Moving country after a gift is sent.</strong> On mainnet, a stock gift for someone now in a country where stocks are not offered would convert to gold on opening. In practice mode it opens as it is.</li>
        <li><strong>GeckoTerminal and Solana can disagree.</strong> GeckoTerminal reports no mint authority for SPYx while Solana shows one. The check reads authorities from Solana and identity from Coingecko.</li>
        <li><strong>New gifts have a two-point line</strong> until Coingecko&apos;s daily history has a day to draw.</li>
        <li><strong>Amounts.</strong> Gifts are $5 to $100 and pots up to $1,000 during the beta. Practice gifts without a wallet are $5 to $25.</li>
        <li><strong>No audit.</strong> The program has {counts.program.tests} tests of its own and the app has {counts.app.tests}; nobody else has audited it.</li>
      </ul>
    </>
  );
}
