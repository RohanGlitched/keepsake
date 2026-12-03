import type { Metadata } from "next";
import Link from "next/link";
import { cgMetaShared } from "@/lib/cg";
import { programId } from "@/lib/solana/program";
import { explorer } from "@/lib/solana/relayer";
import { DocHead } from "@/components/site/Ui";
import { DOC_GROUPS } from "./groups";
import HashRedirect from "./HashRedirect";

export const metadata: Metadata = { title: "Docs", description: "How Keepsake works, where every number comes from, what keeps a gift safe and what is not finished yet." };
export const revalidate = 600;

export default async function DocsHome() {
  const meta = await cgMetaShared().catch(() => null);
  const pid = programId().toBase58();
  return (
    <>
      <HashRedirect />
      <DocHead title="Docs" lede="How a Keepsake gift works, where every number comes from, what keeps it safe and what is not finished yet. Written for the person giving, the person opening, and anyone checking our work." />

      <h2 style={{ marginTop: 28 }}>How a gift moves</h2>
      <ol className="k-flow">
        <li><b>Choose</b>Pick the S&amp;P 500, gold, Bitcoin or dollars, in your currency.</li>
        <li><b>Check</b>The pick is the best of our reviewed tokens that pass Coingecko&apos;s registry, depth and price checks.</li>
        <li><b>Seal</b>The tokens go into a vault on Solana that only the link opens.</li>
        <li><b>Open</b>They open it, in their currency, on or after the date.</li>
        <li><b>Receipt</b>Every number behind the pick is hashed and kept with the gift.</li>
      </ol>

      <h2>Pick a page</h2>
      <div className="k-cards">
        {DOC_GROUPS.flatMap((g) => g.items).filter((i) => i.href !== "/docs").map((i) => (
          <Link key={i.href} href={i.href}><h3>{i.label}</h3><p>{i.desc}</p></Link>
        ))}
      </div>

      <h2>Right now</h2>
      <dl className="k-kv">
        <dt>Mode</dt><dd>Practice. Gifts are real transactions on Solana devnet, using look-alike tokens priced from live Coingecko data. <Link href="/docs/practice">What that means</Link>.</dd>
        <dt>Gift program</dt><dd><a href={explorer("address", pid)} target="_blank" rel="noreferrer"><code>{pid}</code></a></dd>
        <dt>Coingecko calls this month</dt><dd>{meta ? meta.calls.toLocaleString("en") : "Not available"}, counted by the app itself. <Link href="/docs/data">By endpoint</Link>.</dd>
        <dt>Run it with no keys</dt><dd><code>npm ci &amp;&amp; npm run demo</code> serves the app on recorded real Coingecko responses, with no API key or wallet. Sending a gift stays off. See the README.</dd>
        <dt>Source code</dt><dd><a href="https://github.com/RohanGlitched/keepsake" target="_blank" rel="noreferrer">github.com/RohanGlitched/keepsake</a></dd>
      </dl>
      <p className="attr"><a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a></p>
    </>
  );
}
