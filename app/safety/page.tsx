import type { Metadata } from "next";
import Link from "next/link";
import { PageHero, Icon } from "@/components/site/Ui";

export const metadata: Metadata = {
  title: "Safety in plain words",
  description: "Who can do what with a Keepsake gift: the sender, the person opening it, a pot organiser, the companies behind the tokens, and Keepsake itself.",
};

const TOC: [string, string][] = [
  ["short", "The short version"],
  ["who", "Who can do what"],
  ["key", "The link is the key"],
  ["issuers", "What token issuers can do"],
  ["pots", "Pots and who controls them"],
  ["upgrade", "Our own power to upgrade"],
  ["private", "What we cannot see"],
  ["practice", "Practice mode"],
  ["gone", "If Keepsake disappears"],
];

export default function Safety() {
  return (
    <>
      <PageHero
        title="Safety in plain words"
        lede="A gift is held by a program on Solana, not by us. That is a real protection, and it is not the whole story. Here is who can do what, including the things we would rather not have to say."
      />
      <div className="wide k-docs">
        <aside className="k-dnav" aria-label="On this page">
          <div className="k-dgroup">
            <div className="gh">On this page</div>
            <ul>{TOC.map(([id, l]) => <li key={id}><a href={`#${id}`}>{l}</a></li>)}</ul>
          </div>
        </aside>
        <article className="k-doc">
          <h2 id="short" style={{ marginTop: 0 }}>The short version</h2>
          <ul className="k-ul">
            <li><strong>It is held in a vault that the date locks.</strong> The program will not open it before the date, and the date is checked by the Solana network, not by our server. The sender can still take it back until it is accepted, and the program can still be upgraded by a 2-of-3 multisig that one developer controls (see below).</li>
            <li><strong>Only the link opens it.</strong> The key is the part of the link after the # sign, which is never sent to us.</li>
            <li><strong>The sender can take it back until the person accepts it.</strong> That includes a sealed gift.</li>
            <li><strong>Three parties have powers worth knowing:</strong> the companies that make the tokens, a pot&apos;s organiser, and Keepsake, which can still upgrade its own program today through a multisig that one person holds.</li>
            <li><strong>Everything is in practice mode.</strong> No real money is held yet.</li>
          </ul>

          <h2 id="who">Who can do what</h2>
          <table className="data-table">
            <thead><tr><th>Who</th><th>Can</th><th>Cannot</th></tr></thead>
            <tbody>
              <tr><td data-label="">The sender</td><td data-label="Can">Take the gift back in full until the person accepts it. Top it up.</td><td data-label="Cannot">Take it back after it is accepted. Read the note once it is sealed.</td></tr>
              <tr><td data-label="">The person opening</td><td data-label="Can">Accept the gift, then open it on or after the date.</td><td data-label="Cannot">Open it early, or open it without the key from the link.</td></tr>
              <tr><td data-label="">Anyone with the link</td><td data-label="Can">Open an unaccepted gift once the date has passed.</td><td data-label="Cannot">Change who it is for after it is accepted.</td></tr>
              <tr><td data-label="">A pot organiser</td><td data-label="Can">Choose which wallet the pot goes to when it opens, close it, or cancel it and refund every guest in proportion.</td><td data-label="Cannot">Be made to refund. Guests get their money back only if the organiser cancels, so chip in only to an organiser you trust.</td></tr>
              <tr><td data-label="">The token issuer</td><td data-label="Can">Pause, freeze or move tokens it made, wherever they are.</td><td data-label="Cannot">Read your note or open a gift for itself.</td></tr>
              <tr><td data-label="">Keepsake</td><td data-label="Can">Upgrade the program today. Pay network fees. Run chores: the keeper opens a time-locked gift that has been accepted once its date has passed, and handles refunds.</td><td data-label="Cannot">Open a gift that nobody has accepted, open one before its date, read its note, or see the key in your link.</td></tr>
            </tbody>
          </table>

          <h2 id="key">The link is the key</h2>
          <p>The last part of a gift link, after the <code>#</code>, is a secret made in the sender&apos;s browser. Browsers never send that part to a server, so we never see it. Gift and card pages remove it from the address bar as soon as they load and send no referrer. Pages that offer sign-in also load Privy, the sign-in provider, and Privy&apos;s own code calls a few services of its own: a bot check from Cloudflare and error monitoring (Datadog). Apart from those, we add no analytics, ads or widgets of ours.</p>
          <div className="notice"><Icon name="eye" /><span><b>What you are trusting.</b> The page that uses the key is code our server sends to your browser. If our site were changed, that code could read the key. Our content policy limits where pages can connect, but it still allows inline scripts and the Privy sign-in code, so it is not a strong barrier. It is the part of the chain you are trusting.</span></div>
          <p>Anyone who holds the whole link can open the gift, so send it only to the person it is for. A printed card can carry a passphrase as a second lock. It slows down a thief who finds the card. It is not strong against someone determined, so pick a long one.</p>

          <h2 id="issuers">What token issuers can do</h2>
          <p>Tokenized stocks and gold are made by regulated companies. They hold the real shares or gold, and their tokens keep some powers for the issuer. These are true of every tokenized stock, not only the ones we use.</p>
          <ul className="k-ul">
            <li><strong>Pause all transfers.</strong> A paused gift waits and nothing is lost. It opens when the issuer resumes.</li>
            <li><strong>Freeze a vault.</strong> While frozen, a gift cannot be opened and the sender cannot cancel it either.</li>
            <li><strong>Move or burn tokens from any account</strong>, for example under a court order. That includes a gift&apos;s vault. If it happens, the gift page says so, and whatever is left still opens.</li>
            <li><strong>Adjust the amount for splits and dividends.</strong> We show the adjusted amount.</li>
            <li><strong>Add a transfer hook.</strong> Some tokens allow the issuer to attach a rule to every transfer later. It would need an app update to keep working.</li>
          </ul>
          <p>The gift page names the issuer and says this in one line. The details live in <Link href="/docs/check">the token check</Link>, which reads each power straight from Solana.</p>

          <h2 id="pots">Pots and who controls them</h2>
          <p>A pot is one gift many people add to. The organiser holds the sender&apos;s role. That means the organiser chooses where the pot goes when it opens, and can close it or cancel it and refund every guest in proportion. Guests are refunded only if the organiser cancels; nothing else forces a refund. Guests see who the organiser is before they chip in.</p>
          <p>The organiser&apos;s controls are kept in the browser they made the pot in, under My gifts. If that browser&apos;s data is cleared, nobody can cancel the pot, so organisers should save the link.</p>

          <h2 id="upgrade">Our own power to upgrade</h2>
          <p>The gift program can still be upgraded. Its upgrade authority is a 2-of-3 Squads multisig (vault <code>8LzguoJGTbNqY4dajvYucsDzUqvJkadByRzdgrK77pEH</code>, multisig <code>8nsh5BiJ2rkheYBRqVyUteQp81L7kH4NybKAgXbbkC8</code>), but all three members are keys held by one developer, so today it is one person&apos;s power. Whoever controls it could replace the program, and because the program owns every vault, that is a power over every gift. It exists because the program is new and we may need to fix it. The last upgrade (4 Dec 2026) went through that multisig: two members approved a Squads vault transaction, and the program now has the hash <code>300b4c1ea1c4acf0752623757fb0be897714625d9261d96d6fb9734a937f992e</code>. The steps and transaction ids are in <a href="https://github.com/RohanGlitched/keepsake/blob/main/docs/UPGRADE-AND-VERIFY.md" target="_blank" rel="noreferrer">docs/UPGRADE-AND-VERIFY.md</a>.</p>
          <p>Before any real money is held, the three members must be separate people with a time lock of at least 48 hours, or the program must be locked for good. Until then, treat Keepsake as a prototype. The key&apos;s address is public on <Link href="/docs/program">the program page</Link>.</p>

          <h2 id="private">What we cannot see</h2>
          <p>The note on a gift is encrypted in the sender&apos;s browser with a key from the link. We store the scrambled text and cannot read it. Pot notes are different: they are public on the pot&apos;s wall, like a guest book.</p>

          <h2 id="practice">Practice mode</h2>
          <p>Keepsake runs on Solana&apos;s test network. Every gift is a real transaction through the real program, but the tokens are look-alikes with no market value, priced off the real tokens from live Coingecko data. No money is charged. The person opening a gift can sign in with Google or email, or skip that and keep a wallet on their phone. A wallet kept on the phone is lost if the browser is cleared. <Link href="/docs/practice">The full list of what is real and what is a stand-in</Link>.</p>

          <h2 id="gone">If Keepsake disappears</h2>
          <p>The gift program does not need our servers. With the link key and an ordinary Solana wallet keypair that holds a little SOL for fees, anyone can open a gift using <code>scripts/open-gift.mjs</code> in the public repository. It talks only to a Solana RPC node, not to us. A wallet app cannot do this by tapping buttons: it takes that script, or the steps on <Link href="/docs/program">the program page</Link>. Gifts whose token has a transfer hook that asks for extra accounts are not handled by the script today.</p>

          <div className="notice"><Icon name="shield" /><span><b>Found a problem?</b> Tell us on <a href="https://github.com/RohanGlitched/keepsake/issues" target="_blank" rel="noreferrer">GitHub</a>. We would rather hear it than not.</span></div>
        </article>
      </div>
    </>
  );
}
