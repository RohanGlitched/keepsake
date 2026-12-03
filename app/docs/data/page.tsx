import type { Metadata } from "next";
import { cgMetaShared, TTL } from "@/lib/cg";
import { asOf } from "@/components/Attr";
import { DocHead, Cite } from "@/components/site/Ui";

export const metadata: Metadata = { title: "Data sources", description: "The exact Coingecko and GeckoTerminal calls Keepsake makes, what each one powers, how long it is cached and how often it has been called." };
export const revalidate = 600;

const SOURCES: { family: string; label: string; powers: string; ttl: number }[] = [
  { family: "/simple/price", label: "/simple/price", powers: "Every live value in 73 currencies, pot totals, the home page", ttl: TTL.price },
  { family: "/coins/{id}/market_chart", label: "/coins/{id}/market_chart?days=365&interval=daily", powers: "The engraved line and the year-ago sample", ttl: TTL.chart },
  { family: "/coins/{id}/market_chart/range", label: "/coins/{id}/market_chart/range", powers: "Growth since the gift day", ttl: TTL.range },
  { family: "/rwas/{id}", label: "/rwas/{id}?tokens=true", powers: "Which issuers' tokens exist for an asset; the fake-token guard", ttl: TTL.rwa },
  { family: "/rwas/markets", label: "/rwas/markets", powers: "Size of the tokenized market, for context lines", ttl: TTL.rwaMarkets },
  { family: "/coins/{id}", label: "/coins/{id}", powers: "Identity: the address and decimals Coingecko lists", ttl: TTL.coin },
  { family: "/coins/{id}/tickers", label: "/coins/{id}/tickers?depth=true", powers: "Venue prices and depth for the receipt", ttl: TTL.tickers },
  { family: "/onchain/networks/solana/tokens/{mint}/info", label: "/onchain/networks/solana/tokens/{mint}/info", powers: "Verified flag, holders and score, for the guard", ttl: TTL.tokenInfo },
  { family: "/onchain/networks/solana/tokens/{mint}/pools", label: "/onchain/networks/solana/tokens/{mint}/pools", powers: "Pool depth for choosing a token", ttl: TTL.pools },
];
const ttlText = (s: number) => (s >= 3600 ? `${Math.round(s / 3600)} h` : s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`);

export default async function Data() {
  const meta = await cgMetaShared().catch(() => null);
  return (
    <>
      <DocHead title="Data sources" lede="Every price, chart and depth figure on Keepsake comes from these calls, made from our server only. Nothing is hard-coded and nothing is guessed." />

      <h2>What Coingecko does here</h2>
      <p>Coingecko is the reason Keepsake can show a true number, in any currency, and refuse a fake token. It does five jobs: the price, the history, your currency, the guard and the receipt.</p>
      <table className="data-table">
        <thead><tr><th>Endpoint</th><th>What it powers</th><th>Cached</th><th>Calls this month</th><th>Last fetched</th></tr></thead>
        <tbody>
          {SOURCES.map((s) => {
            const e = meta?.byEndpoint[s.family];
            return (
              <tr key={s.family}>
                <td data-label=""><code>{s.label}</code></td>
                <td data-label="Powers">{s.powers}</td>
                <td data-label="Cached" className="tabular">{ttlText(s.ttl)}</td>
                <td data-label="Calls this month" className="tabular">{e?.calls?.toLocaleString("en") ?? 0}</td>
                <td data-label="Last fetched" className="tabular">{e?.last ? `${new Date(e.last).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}, ${asOf(e.last)}` : "Not yet"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="small">Total this month: {meta ? meta.calls.toLocaleString("en") : "not available"} calls, counted by the app itself. Also read: Jupiter&apos;s public quote API for live buy prices, and Solana mainnet RPC for token facts (extensions, pause flag, multiplier, authorities). Mainnet is read only.</p>

      <h2>Limits, and how we stay inside them</h2>
      <ul className="k-ul">
        <li><strong>Pacing.</strong> At most four calls in flight, spaced 120 ms apart, so a busy minute stays far under the plan&apos;s per-minute limit.</li>
        <li><strong>Backoff.</strong> A 429 or a 5xx is retried after 1, 2 and 4 seconds.</li>
        <li><strong>Caching.</strong> Each call is cached for the time shown above, in memory and on disk. One cached copy serves every visitor, so more visitors do not mean more calls.</li>
        <li><strong>Failure.</strong> If a call fails, the page shows the last good value with its time, marked as stale.</li>
        <li><strong>Server only.</strong> The API key never reaches a browser. Pages are built on our server and stored at the edge.</li>
      </ul>
      <h2>Attribution</h2>
      <p>Prices and history come from Coingecko and pool data from GeckoTerminal. Both are named wherever their data appears: on the home page, the gift page, the receipt and the footer.</p>
      <Cite />
    </>
  );
}
