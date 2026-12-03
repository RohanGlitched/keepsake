import type { Metadata } from "next";
import Link from "next/link";
import { cgMetaShared, TTL } from "@/lib/cg";
import { choose } from "@/lib/choose";
import { RULE, MIN_POOLS_USD, MAX_COST_PCT, TIE_PCT } from "@/lib/pick";
import { BASKETS, PRACTICE } from "@/lib/catalogue";
import { ELIGIBILITY_VERSION, NO_STOCKS, SANCTIONED } from "@/lib/eligibility";
import { countryName } from "@/lib/fiat";
import { programId } from "@/lib/solana/program";
import { explorer, relayerBalance, relayerConfigured, FLOORS } from "@/lib/solana/relayer";
import { asOf } from "@/components/Attr";
import ReceiptLine from "@/components/ReceiptLine";
import DocsNav, { type DocSection } from "./DocsNav";
import GuardBox from "./GuardBox";

export const metadata: Metadata = { title: "Care booklet", description: "How Keepsake works, what keeps a gift safe, where every number comes from, and what isn't finished yet." };
export const revalidate = 600;

const SECTIONS: DocSection[] = [
  { id: "how", label: "How it works", glyph: "knot" },
  { id: "safety", label: "Safety", glyph: "seal" },
  { id: "check", label: "Check a token", glyph: "scale" },
  { id: "data", label: "Data sources", glyph: "chart" },
  { id: "method", label: "Choosing a token", glyph: "list" },
  { id: "program", label: "The gift program", glyph: "vault" },
  { id: "api", label: "Actions and API", glyph: "plug" },
  { id: "eligibility", label: "Where it works", glyph: "map" },
  { id: "practice", label: "Practice mode", glyph: "leaf" },
  { id: "limits", label: "Limits and known issues", glyph: "flag" },
  { id: "glossary", label: "Glossary", glyph: "book" },
  { id: "changelog", label: "Changelog", glyph: "list" },
];

const SOURCES: { family: string; label: string; powers: string; ttl: number; gt?: boolean }[] = [
  { family: "/simple/price", label: "Coingecko /simple/price (all tokens × 73 currencies, one call)", powers: "Every live value, pot totals, the shelf", ttl: TTL.price },
  { family: "/rwas/{id}", label: "Coingecko /rwas/{id}?tokens=true", powers: "Which issuer tokens exist for an asset; the token check", ttl: TTL.rwa },
  { family: "/rwas/markets", label: "Coingecko /rwas/markets", powers: "Size of the tokenized market, for context lines", ttl: TTL.rwaMarkets },
  { family: "/coins/{id}", label: "Coingecko /coins/{id}", powers: "Identity: the mint address and decimals Coingecko lists", ttl: TTL.coin },
  { family: "/coins/{id}/tickers", label: "Coingecko /coins/{id}/tickers?depth=true", powers: "Exchange prices for the reference price", ttl: TTL.tickers },
  { family: "/coins/{id}/market_chart", label: "Coingecko /coins/{id}/market_chart?days=365", powers: "The ribbon, and “if given a year ago”", ttl: TTL.chart },
  { family: "/coins/{id}/market_chart/range", label: "Coingecko /coins/{id}/market_chart/range", powers: "Growth since the gift day", ttl: TTL.range },
  { family: "/onchain/networks/solana/tokens/{mint}/info", label: "GeckoTerminal /tokens/{mint}/info", powers: "Verified flag, holders, score; the token check", ttl: TTL.tokenInfo, gt: true },
  { family: "/onchain/networks/solana/tokens/{mint}/pools", label: "GeckoTerminal /tokens/{mint}/pools", powers: "Pool depth for choosing a token", ttl: TTL.pools, gt: true },
];

const ttlText = (s: number) => (s >= 3600 ? `${Math.round(s / 3600)} h` : s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`);

const INSTRUCTIONS: [string, string, string][] = [
  ["0", "create", "Makes the gift record and checks the vault, mint and unlock date. The fee wallet pays the deposit."],
  ["1", "deposit", "Moves tokens from the sender or a guest into the vault, measuring what actually arrived."],
  ["2", "accept", "The claim key binds a recipient. Used for sealed gifts: accept now, open on the date."],
  ["3", "open", "Pays everything in the vault to the recipient and closes the gift. Needs the claim key, or a past date if accepted."],
  ["4", "cancel", "The sender takes an unaccepted gift back. For a pot, it starts refunds."],
  ["5", "refund", "Pays one guest their share of a cancelled pot. Anyone can run it."],
  ["6", "close_pot", "The organiser stops new chip-ins."],
  ["7", "sweep_empty", "Closes a gift whose vault an issuer has emptied. Anyone can run it."],
  ["8", "close_chip", "Closes a guest's chip-in record after the pot is opened, returning its deposit."],
];

const TESTS = [
  "SPL token gift opened with the claim key", "Token-2022 gift with the same extensions as xStocks", "PAXG-like gift with a zero transfer fee",
  "Measured deposits, and a deposit that shrinks the vault", "Only the sender can fund a single gift", "Wrong claim key and missing signatures refused",
  "Sealed gift: accept, then open after the date", "Unlock more than 20 years out refused", "Vault not owned by the gift refused",
  "Gift address pre-funded by an attacker still works", "Cancel before accept returns the tokens", "Pot with many guests, opened by the couple",
  "Cancelled pot refunds pro rata after a partial seizure", "Issuer drains part of a vault; the rest still opens; empty gifts close",
  "Paused mint blocks moves, then resumes", "Transfer fee raised mid-gift; net accounting", "Transfer hook accounts passed through",
  "Real mainnet SPYx account, loaded as a fixture", "Real SPYon fixture", "Real PAXG fixture", "Real XAUt0 fixture", "Real USDC fixture",
];

export default async function DocsPage() {
  const meta = await cgMetaShared();
  const pid = programId().toBase58();
  const [nvda, bal] = await Promise.all([choose("nvidia", 25, "IN").catch(() => null), relayerConfigured() ? relayerBalance() : Promise.resolve(null)]);
  const stockSwaps = NO_STOCKS.map((c) => countryName(c)).sort();

  return (
    <>
      <section className="table-band" style={{ padding: "40px 0 28px" }}>
        <div className="wide stack" style={{ gap: 10 }}>
          <h1>Care booklet</h1>
          <p className="lede" style={{ maxWidth: "62ch" }}>How a Keepsake gift works, what keeps it safe, where every number comes from, and what isn&apos;t finished yet. Written for the person giving, the person opening, and anyone checking our work.</p>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 36 }}>
        <div className="wide">
          <div className="booklet">
            <DocsNav sections={SECTIONS} />
            <article className="leaf">
              <svg className="deckle" viewBox="0 0 400 8" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0 8 L0 4 Q 5 1 10 4 T 20 4 T 30 3 T 40 4 T 50 5 T 60 3 T 70 4 T 80 4 T 90 3 T 100 4 T 110 5 T 120 3 T 130 4 T 140 4 T 150 3 T 160 5 T 170 4 T 180 3 T 190 4 T 200 4 T 210 3 T 220 5 T 230 4 T 240 3 T 250 4 T 260 4 T 270 5 T 280 3 T 290 4 T 300 4 T 310 3 T 320 5 T 330 4 T 340 3 T 350 4 T 360 4 T 370 3 T 380 5 T 390 4 T 400 4 L 400 8 Z" fill="currentColor" />
              </svg>

              <section id="how">
                <h2>How it works</h2>
                <ol className="steps">
                  <li><h3>You choose something real</h3><p className="muted">A slice of the S&P 500, NVIDIA, Apple, Tesla, gold, Bitcoin, dollars or euros, for an amount in your own currency.</p></li>
                  <li><h3>We pick the best token for it</h3><p className="muted">Several companies issue tokens that track the same asset. Keepsake compares them live and writes down why it chose one. That record is the receipt.</p></li>
                  <li><h3>The gift is sealed in a vault</h3><p className="muted">The tokens go into a vault on Solana that only the gift&apos;s link can open. You get the link, a QR and a printable card.</p></li>
                  <li><h3>They untie it</h3><p className="muted">They open the link, sign in, and untie the ribbon. The value shows in their currency, with how it has grown since you gave it. We pay the network fees.</p></li>
                </ol>
              </section>

              <section id="safety">
                <h2>Safety in plain words</h2>
                <h3>Who holds the gift</h3>
                <p>Not us. The tokens sit in a vault owned by the gift program on Solana. Keepsake&apos;s servers can&apos;t open a gift, move it or send it somewhere else. Only the gift&apos;s link can open it, and only the sender can cancel it before it&apos;s opened.</p>
                <h3>The link is the key</h3>
                <p>The last part of a gift link, after the <code>#</code>, is a secret key made in the sender&apos;s browser. Browsers never send that part to a server, so we never see it. Gift and card pages remove it from the address bar as soon as they load, send no referrer, and load no third-party scripts. Anyone holding the link can open the gift, so share it like cash in an envelope. You can add a passphrase for a second lock.</p>
                <h3>What the issuer can do</h3>
                <p>Tokenized stocks and gold are issued by regulated companies, and their tokens carry powers the issuer keeps:</p>
                <ul>
                  <li><strong>Move or burn tokens from any account</strong> (a &ldquo;permanent delegate&rdquo;), for example under a court order. This includes a gift&apos;s vault. If it happens, the gift page says so, and whatever is left still opens.</li>
                  <li><strong>Pause all transfers.</strong> A paused gift waits; nothing is lost. It opens when the issuer resumes.</li>
                  <li><strong>Adjust the amount for splits and dividends</strong> (a &ldquo;scaled UI amount&rdquo;). We show the adjusted amount.</li>
                </ul>
                <h3>What we can&apos;t see</h3>
                <p>The message on a gift is encrypted in the sender&apos;s browser with a key from the link. We store the scrambled text and can&apos;t read it. Pot notes are different: they are public on the pot&apos;s wall, like a guest book.</p>
                <h3>If Keepsake disappears</h3>
                <p>The gift program doesn&apos;t need our servers. With the link, anyone can open a gift using a standard Solana wallet and the instructions in <a href="#program">The gift program</a>.</p>
              </section>

              <section id="check">
                <h2>Check a token</h2>
                <p>Fake tokens copy real names for free. Paste any Solana token address and we&apos;ll tell you whether Coingecko lists it as a real issuer token, and which powers its issuer holds, read straight from Solana.</p>
                <GuardBox />
              </section>

              <section id="data">
                <h2>Data sources</h2>
                <p>Every price, chart and depth figure on Keepsake comes from these endpoints, called from our server only. Calls are spaced to stay well under 100 a minute, retried with backoff, and cached for the time shown. If a call fails we show the last good value with its time.</p>
                <table className="data-table">
                  <thead><tr><th>Endpoint</th><th>What it powers</th><th>Cache</th><th>Calls this month</th><th>Last fetched</th></tr></thead>
                  <tbody>
                    {SOURCES.map((s) => {
                      const e = meta.byEndpoint[s.family];
                      return (
                        <tr key={s.family}>
                          <td data-label=""><code>{s.label}</code></td>
                          <td data-label="Powers">{s.powers}</td>
                          <td data-label="Cache" className="tabular">{ttlText(s.ttl)}</td>
                          <td data-label="Calls this month" className="tabular">{e?.calls?.toLocaleString("en") ?? 0}</td>
                          <td data-label="Last fetched" className="tabular">{e?.last ? `${new Date(e.last).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}, ${asOf(e.last)}` : "Not yet"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="small muted">Total this month: {meta.calls.toLocaleString("en")} calls. Also used: Jupiter&apos;s public quote API for live buy prices, and Solana mainnet RPC for mint facts (extensions, pause flag, multiplier, authorities).</p>
                <p className="attr"><a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a>. <a href="https://www.geckoterminal.com" target="_blank" rel="noreferrer">On-chain data provided by GeckoTerminal</a></p>
              </section>

              <section id="method">
                <h2>How we choose a token</h2>
                <p>{RULE}</p>
                <ul>
                  <li><strong>Reference price.</strong> The median of every issuer&apos;s Coingecko price for the asset plus the top three exchange prices for the lead token, so no single issuer sets it.</li>
                  <li><strong>Cost.</strong> What a live Jupiter quote would actually pay per token for the gift amount, against the reference. Anything over {MAX_COST_PCT}% is dropped.</li>
                  <li><strong>Depth.</strong> Solana pools must hold at least ${(MIN_POOLS_USD / 1000).toFixed(0)}k, so the recipient can sell without moving the price.</li>
                  <li><strong>Ties.</strong> Within {TIE_PCT}%, the deeper pools win, then the token with more holders.</li>
                  <li><strong>Proof.</strong> The whole record is hashed (SHA-256) and the hash is written into the gift on chain.</li>
                </ul>
                <h3>Today, live: NVIDIA for $25</h3>
                {nvda ? <ReceiptLine receipt={nvda.receipt} hash={nvda.hash} /> : <p className="muted">The live comparison is unavailable right now. Try again in a minute.</p>}
              </section>

              <section id="program">
                <h2>The gift program</h2>
                <p>A Solana program written in Rust with Pinocchio. One code path handles both token programs (SPL Token and Token-2022) and every extension the real tokens use.</p>
                <dl className="kv">
                  <dt>Program id (devnet)</dt><dd><a href={explorer("address", pid)} target="_blank" rel="noreferrer"><code>{pid}</code></a></dd>
                  <dt>Upgrade authority</dt><dd><code>C19gQjj8L7Qy2PYj7QxgiMhJhi9dvC89TrU8gA5BK4mM</code></dd>
                  <dt>Binary</dt><dd>49,432 bytes, sha256 <code>8618b6a4…d63b3e</code>, matching the deployed bytes</dd>
                  <dt>Mainnet</dt><dd>Not deployed yet</dd>
                  <dt>Fee wallet</dt><dd>{bal == null ? "Unavailable" : `${bal.toFixed(3)} devnet SOL. New gifts pause below ${FLOORS.create} SOL; opens keep working down to ${FLOORS.open} SOL.`}</dd>
                </dl>
                <h3>Accounts</h3>
                <ul>
                  <li><strong>Gift</strong>, 232 bytes, at the address derived from <code>[&quot;gift&quot;, claim_key]</code>. Holds the sender, mint, recipient once accepted, unlock date, total received and the receipt hash.</li>
                  <li><strong>Vault</strong>: the gift&apos;s associated token account for the mint. Explorers show it as held by the gift.</li>
                  <li><strong>Contribution</strong>, 128 bytes, at <code>[&quot;chip&quot;, gift, guest]</code>: one per pot guest, so refunds can be pro rata.</li>
                </ul>
                <h3>Instructions</h3>
                <table className="data-table">
                  <thead><tr><th>#</th><th>Name</th><th>What it does</th></tr></thead>
                  <tbody>{INSTRUCTIONS.map(([n, name, what]) => <tr key={n}><td data-label="#" className="tabular">{n}</td><td data-label="Name"><code>{name}</code></td><td data-label="">{what}</td></tr>)}</tbody>
                </table>
                <h3>Tests: {TESTS.length}, all passing</h3>
                <p className="muted small">Run in LiteSVM against the compiled program, including real mainnet token accounts loaded as fixtures.</p>
                <ul className="small">{TESTS.map((t) => <li key={t}>{t}</li>)}</ul>
                <h3>Open a gift without us</h3>
                <pre>{`claim = Keypair.fromSeed(base58decode(link_fragment))
gift  = PDA(["gift", claim.publicKey], ${pid.slice(0, 8)}…)
tx    = [ createAta(recipient, mint), open(claim, gift, vault, recipient_ata) ]
sign with claim + your wallet, send`}</pre>
              </section>

              <section id="api">
                <h2>Actions and API</h2>
                <p>Every endpoint returns JSON. Transactions come back unsigned or partly signed by the fee wallet; your wallet adds its signature, and we only relay transactions we built, to an allowlisted set of programs.</p>
                <table className="data-table">
                  <thead><tr><th>Endpoint</th><th>What it does</th></tr></thead>
                  <tbody>
                    {[
                      ["GET /api/quote?basket&usd&country", "Live pick, fees and what they will see, in two currencies"],
                      ["POST /api/send/build, /api/send/submit", "Build a gift for the sender to sign, then relay it"],
                      ["POST /api/claim/prepare, /api/claim/submit", "Build the open transaction; the browser checks and signs it with the claim key"],
                      ["GET, POST /api/gift/{address}", "A gift's chain state; release a sealed gift on its date; cancel"],
                      ["GET, POST /api/pot/{slug}", "A pot's total and wall; build and relay a chip-in"],
                      ["GET /api/guard?mint=", "The token check above"],
                      ["GET /api/health", "Fee wallet balance against each floor"],
                    ].map(([e, w]) => <tr key={e}><td data-label=""><code>{e}</code></td><td data-label="">{w}</td></tr>)}
                  </tbody>
                </table>
                <p className="small muted">Solana Actions (Blinks) for chipping in to a pot from any wallet are planned; see <a href="#limits">Limits</a>.</p>
              </section>

              <section id="eligibility">
                <h2>Where it works</h2>
                <p>Rules as of {new Date(ELIGIBILITY_VERSION + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}, the strictest combination of the issuers&apos; own published restrictions. The sender says where the recipient lives, and the recipient confirms it before opening. This isn&apos;t legal advice.</p>
                <h3>Stock gifts become gold in</h3>
                <p className="muted">{stockSwaps.join(", ")}.</p>
                <p className="small faint">Tokenized stocks aren&apos;t offered to people living there. Gold (via PAXG or XAUt0), Bitcoin, dollars and euros still are, except XAUt0 for people in the United States.</p>
                <h3>Not available in</h3>
                <p className="muted">{SANCTIONED.map((c) => countryName(c)).sort().join(", ")}.</p>
              </section>

              <section id="practice">
                <h2>Practice mode</h2>
                <p>Right now Keepsake runs on Solana devnet, a public test network. Every gift is a real transaction through the real gift program, but the tokens are practice tokens with no market value. Each one carries the same powers as the real token it stands for, and is priced off that real token&apos;s live Coingecko price. The choice of token and the receipt use real mainnet data.</p>
                <p>Where the live product would buy the token through Jupiter, practice mode mints the matching practice token in the same transaction. No money is charged and no postage is taken.</p>
                <table className="data-table">
                  <thead><tr><th>Basket</th><th>Practice token</th><th>Priced off</th><th>Program</th></tr></thead>
                  <tbody>
                    {BASKETS.map((b) => {
                      const p = PRACTICE[b.id];
                      return p ? (
                        <tr key={b.id}>
                          <td data-label="">{b.plain}</td>
                          <td data-label="Practice token"><a href={explorer("address", p.mint)} target="_blank" rel="noreferrer">{p.symbol}</a></td>
                          <td data-label="Priced off"><code>{p.mirrors}</code></td>
                          <td data-label="Program">{p.program === "token-2022" ? "Token-2022" : "SPL Token"}</td>
                        </tr>
                      ) : null;
                    })}
                  </tbody>
                </table>
                <p className="small muted">The practice wallet is a key kept in this browser&apos;s storage. It&apos;s fine for test tokens and nothing else. Email sign-in replaces it before real gifts.</p>
              </section>

              <section id="limits">
                <h2>Limits and known issues</h2>
                <ul>
                  <li><strong>Practice only.</strong> The gift program is on devnet. Mainnet needs a security review first.</li>
                  <li><strong>Sign-in with email isn&apos;t live.</strong> Opening uses a practice wallet in the browser, or Phantom set to devnet.</li>
                  <li><strong>Pot refunds have no button yet.</strong> The program supports cancelling a pot and refunding every guest pro rata (it&apos;s tested), but organisers can&apos;t start it from the site yet.</li>
                  <li><strong>Time capsules open when someone presses Open.</strong> After the date, the recipient, or anyone, can release an accepted gift. An automatic keeper is next.</li>
                  <li><strong>Moving country after a gift is sent.</strong> On mainnet, a stock gift for someone now in a country where stocks aren&apos;t offered will convert to gold on opening. In practice mode it opens as it is.</li>
                  <li><strong>GeckoTerminal and Solana can disagree.</strong> GeckoTerminal reports no mint authority for SPYx, while Solana shows one. The token check reads authorities from Solana and identity from Coingecko.</li>
                  <li><strong>Gifts made today</strong> have a two-point growth line until Coingecko&apos;s daily history catches up.</li>
                  <li><strong>One server.</strong> Gift and pot records are kept in files on one server for now; the chain stays the source of truth and every page re-reads it.</li>
                  <li><strong>Amounts.</strong> Gifts are $5 to $100 and pots up to $1,000 during the beta.</li>
                </ul>
              </section>

              <section id="glossary">
                <h2>Glossary</h2>
                <dl className="plain-list">
                  {[
                    ["Token", "A record on a blockchain that says who owns a unit of something. Here, units of a stock fund, gold, Bitcoin or a currency."],
                    ["Tokenized stock", "A token issued by a regulated company that holds the real share and tracks its price. It isn't the share itself and has no voting rights."],
                    ["Solana", "The public blockchain where Keepsake gifts live. Transactions settle in seconds for a fraction of a cent."],
                    ["Wallet", "An app or key that holds tokens. Recipients will get one made for them when they sign in with email; in practice mode, the browser makes one."],
                    ["Mint", "The address that defines a token. Two tokens with the same name can have different mints; only one is real."],
                    ["Claim key", "The secret in a gift link after the #. Whoever holds it can open the gift."],
                    ["Vault", "The account that holds a gift's tokens until it's opened. It belongs to the gift program, not to Keepsake."],
                    ["Receipt", "The record of why a token was chosen, with every number. Its fingerprint (hash) is stored in the gift."],
                    ["Devnet", "Solana's public test network. Same software, worthless tokens."],
                    ["Fee wallet", "Keepsake's wallet that pays network fees and deposits so recipients don't need any."],
                  ].map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}
                </dl>
              </section>

              <section id="changelog">
                <h2>Changelog</h2>
                <dl className="plain-list">
                  <div>
                    <dt>2 December 2026</dt>
                    <dd>First practice release. Gift program deployed to devnet with 22 tests. Send a gift, open it by untying the ribbon, sealed gifts, group pots with a public wall, printable cards, My gifts with cancel, live receipts for every pick, the token check, and this booklet.</dd>
                  </div>
                </dl>
                <p className="small"><Link href="/send">Send a practice gift</Link> or <Link href="/g/sample">open the sample</Link>.</p>
              </section>
            </article>
          </div>
        </div>
      </section>
    </>
  );
}
