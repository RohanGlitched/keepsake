import Link from "next/link";
import GiftBox from "@/components/GiftBox";
import Attr from "@/components/Attr";
import CurrencyPicker from "@/components/CurrencyPicker";
import CountryCheck from "@/components/CountryCheck";
import ReceiptLine from "@/components/ReceiptLine";
import { viewerFrom, shelf, chartFor } from "@/lib/views";
import { choose } from "@/lib/choose";
import { priceIn } from "@/lib/market";
import { formatFiat, formatPct, fiatName, countryName } from "@/lib/fiat";
import { store } from "@/lib/store";
import { basketById } from "@/lib/catalogue";
import { explorer } from "@/lib/solana/relayer";
import { rawToUi } from "@/lib/amount";
import { PRACTICE } from "@/lib/catalogue";

export const revalidate = 300;

export default async function Home({ params }: { params: Promise<{ vc: string }> }) {
  const { fiat, country } = viewerFrom((await params).vc);
  const [{ items, book }, hero, nv, gifts, pots] = await Promise.all([
    shelf(fiat, country),
    chartFor("sp500-xstock", fiat),
    choose("nvidia", 100, "IN").catch(() => null),
    store.listGifts({ limit: 12 }),
    store.listPots(20).then((ps) => ps.filter((p) => p.listed).slice(0, 3)),
  ]);
  const spy = priceIn(book, "sp500-xstock", fiat);
  const spyUsd = priceIn(book, "sp500-xstock", "usd");
  const fx = spy && spyUsd ? spy / spyUsd : null;
  const local25 = fx ? 25 * fx : null;
  const first = hero.raw[0]?.[1];
  const last = hero.raw[hero.raw.length - 1]?.[1];
  const yearAgoValue = local25 && first && last ? local25 * (last / first) : null;
  const yearPct = first && last ? (last / first - 1) * 100 : null;
  const spyItem = items.find((i) => i.basket.id === "sp500");
  const cur = fiatName(fiat);
  const sealed = gifts.find((g) => g.unlockTs * 1000 > Date.now() && !g.openSig && !g.cancelSig);
  const pot = pots[0];

  return (
    <>
      {/* 1. Hero: a live gift box whose ribbon is the S&P 500's last year in your currency */}
      <section className="table-band hero">
        <div className="wide hero-grid">
          <div className="hero-copy stack">
            <h1>Give a slice of something real.</h1>
            <p className="lede">
              The S&P 500, gold, Bitcoin or dollars, in a link or a printed card. The person you give to signs in with their email and watches it in their own currency. No crypto
              knowledge needed.
            </p>
            <div className="row hero-ctas">
              <Link href="/send" className="btn btn-primary btn-lg">Send a gift</Link>
              <Link href="/g/sample" className="btn btn-quiet btn-lg">Open a sample gift</Link>
            </div>
            <CurrencyPicker value={fiat} />
          </div>
          <div className="hero-object">
            <GiftBox values={hero.pts.map((p) => p[1])} family="stock" label={`A gift box. Its ribbon traces the S&P 500 token over the last year in ${cur}.`} />
            <div className="hero-tag">
              <span className="tag">
                <span className="faint small">For Maya</span>
                <strong className="tabular">{formatFiat(local25, fiat)} of the S&P 500</strong>
              </span>
            </div>
            <p className="small muted hero-caption">
              The ribbon is SPYx, the S&P 500 token, over the last 365 days in {cur}.{" "}
              {yearAgoValue != null && yearPct != null && (
                <>
                  Given a year ago, this gift would be worth <strong className="tabular">{formatFiat(yearAgoValue, fiat)}</strong> today ({formatPct(yearPct)} counted in {cur}
                  {spyItem?.yearPctUsd != null && fiat !== "usd" ? `, ${formatPct(spyItem.yearPctUsd)} in dollars` : ""}).
                </>
              )}
            </p>
            <Attr at={book.fetchedAt} stale={book.stale} />
          </div>
        </div>
      </section>

      {/* 2. What's inside */}
      <section className="section">
        <div className="wide">
          <div className="section-head">
            <h2>What&apos;s inside</h2>
            <p className="lede">Eight boxes. Each ribbon is that asset&apos;s last year, priced in {cur}. The token inside is picked live from Coingecko data, and the reason is written down.</p>
          </div>
          <ul className="shelf">
            {items.map((it) => (
              <li key={it.basket.id} className="shelf-item">
                <Link href={`/send?basket=${it.basket.id}`} className="shelf-link" aria-label={`Send ${it.basket.plain}`}>
                  <GiftBox values={it.series} family={it.basket.family} compact label={`${it.basket.plain}: last year's price as a ribbon`} />
                  <div className="shelf-meta">
                    <h3>{it.basket.plain}</h3>
                    <p className="tabular shelf-price">
                      {formatFiat(it.price, fiat)} <span className={`chg ${it.yearPctFiat != null && it.yearPctFiat < 0 ? "down" : "up"}`}>{formatPct(it.yearPctFiat)} in a year</span>
                    </p>
                    <p className="small muted">{it.symbol ? `Today we'd use ${it.symbol}.` : "Paused: no token passes our checks."}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <Attr at={book.fetchedAt} gt />
        </div>
      </section>

      {/* 3. How it works: really a sequence */}
      <section className="section" id="how">
        <div className="col">
          <div className="section-head">
            <h2>How it works</h2>
            <p className="lede">Four steps, and only the first one needs a crypto wallet.</p>
          </div>
          <ol className="steps">
            <li>
              <h3>Pick a box and an amount</h3>
              <p className="muted">Choose the S&P 500, NVIDIA, Apple, Tesla, gold, Bitcoin, dollars or euros. Type the amount in your currency; we show what they&apos;ll see in theirs.</p>
            </li>
            <li>
              <h3>Write the card</h3>
              <p className="muted">Add a note in your own words, and seal it until a date if you like: a birthday, a wedding day, an 18th. The note is encrypted in your browser.</p>
            </li>
            <li>
              <h3>Wrap it with one signature</h3>
              <p className="muted">Your wallet buys the asset and locks it in a vault on Solana that only the gift link can open. We pay the network fees.</p>
            </li>
            <li>
              <h3>They untie it</h3>
              <p className="muted">They tap the link or scan the card, sign in with email and untie the ribbon. The gift lands in their own wallet, priced in their currency.</p>
            </li>
          </ol>
        </div>
      </section>

      {/* 4. Real gifts (practice gifts on devnet, counted honestly) */}
      <section className="section">
        <div className="col">
          <div className="section-head">
            <h2>Gifts sent so far</h2>
            <p className="lede">
              {gifts.length === 0
                ? "No gifts yet in this practice round. Send the first one; it takes about a minute."
                : `${gifts.length} practice ${gifts.length === 1 ? "gift" : "gifts"} on Solana devnet, newest first. Each one links to its transaction.`}
            </p>
          </div>
          {gifts.length > 0 && (
            <ul className="feed">
              {gifts.slice(0, 6).map((g) => {
                const b = basketById(g.basket);
                const p = PRACTICE[g.basket];
                const ui = rawToUi(g.amountRaw, g.decimals, p?.multiplier ?? 1);
                const now = priceIn(book, g.mirrors, fiat);
                const st = g.openSig ? "Opened" : g.cancelSig ? "Cancelled" : g.unlockTs * 1000 > Date.now() ? "Sealed" : g.kind === "pot" ? "Pot" : "Waiting to be opened";
                return (
                  <li key={g.address} className="slip feed-item">
                    <span className="tabular feed-amt">{now ? formatFiat(ui * now, fiat) : "—"}</span>
                    <span className="min0">
                      of {b?.short ?? g.basket}, to someone in {countryName(g.recipientCountry)}
                      <span className="faint small"> {st}</span>
                    </span>
                    <a className="small" href={explorer("tx", g.openSig ?? g.createSig)} target="_blank" rel="noreferrer">Proof</a>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* 5. Registries */}
      <section className="section">
        <div className="col">
          <div className="pot-teaser envelope">
            <div className="inner stack">
              <h2>One link for the whole wedding</h2>
              <p className="muted">
                87% of couples add a cash fund to their registry (Zola, 2026). A Keepsake pot is that fund as a first portfolio: one link and one QR for the invitation, every guest sees the
                total in their own currency, and the couple opens it on the day.
              </p>
              {pot ? (
                <p>
                  Live now: <Link href={`/pot/${pot.slug}`}>{pot.names}</Link>, {pot.chips.length} {pot.chips.length === 1 ? "chip-in" : "chip-ins"} so far.
                </p>
              ) : null}
              <div className="row">
                <Link href="/pot/new" className="btn btn-primary">Start a group pot</Link>
                {pot && <Link href={`/pot/${pot.slug}`} className="btn btn-quiet">See a live pot</Link>}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Time capsule */}
      <section className="section">
        <div className="col capsule">
          <div className="stack">
            <h2>Seal it until the day</h2>
            <p className="muted">
              Pick a date and the gift program on Solana refuses to open the vault before it, for anyone, including us. The recipient can accept it now so it&apos;s bound to them, and it opens itself on the
              day. Up to 20 years: an 18th birthday works.
            </p>
            {sealed ? (
              <p>
                A practice gift sealed until <strong>{new Date(sealed.unlockTs * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })} (UTC)</strong>.{" "}
                <a href={explorer("address", sealed.address)} target="_blank" rel="noreferrer">See its vault on the explorer</a>.
              </p>
            ) : (
              <p className="faint">No sealed practice gift right now. Choose &quot;Seal until a date&quot; when you send one.</p>
            )}
          </div>
          <svg viewBox="0 0 120 120" className="capsule-seal" aria-hidden="true">
            <circle cx="60" cy="60" r="54" fill="var(--foil)" />
            <circle cx="60" cy="60" r="44" fill="none" stroke="var(--card)" strokeOpacity=".6" strokeDasharray="3 4" />
            <path d="M44 56 h32 v24 h-32z M50 56 v-8 a10 10 0 0 1 20 0 v8" fill="none" stroke="var(--card)" strokeWidth="4" />
          </svg>
        </div>
      </section>

      {/* 7. Why this token */}
      <section className="section">
        <div className="col">
          <div className="section-head">
            <h2>Why this token, in one line</h2>
            <p className="lede">The same share can be sold by several issuers at very different prices. Before every gift we compare them live and keep the receipt.</p>
          </div>
          {nv ? <ReceiptLine receipt={nv.receipt} hash={nv.hash} /> : <p className="faint">The live comparison is unavailable right now. It returns when Coingecko and Jupiter respond.</p>}
        </div>
      </section>

      {/* 8. Safety */}
      <section className="section" id="safety">
        <div className="col">
          <div className="section-head">
            <h2>Safety in plain words</h2>
          </div>
          <dl className="plain-list">
            <div><dt>Where the gift waits</dt><dd>In a vault account on Solana owned by the gift itself. Only the key inside the link can open it, and only after its date.</dd></div>
            <div><dt>Who sees the key</dt><dd>Nobody but the holder of the link. It lives after the # in the address, which browsers never send to any server, ours included.</dd></div>
            <div><dt>If the link leaks</dt><dd>Anyone with it could open an unaccepted gift. Accept a gift as soon as you get it, add a passphrase for printed cards, and the sender can cancel until it&apos;s accepted.</dd></div>
            <div><dt>What issuers can do</dt><dd>Some issuers keep the power to pause, move or burn their tokens anywhere, our vaults included. We can&apos;t block that, and no wallet can. If it happens, the gift page says so and links the transaction.</dd></div>
          </dl>
          <p style={{ marginTop: 18 }}><Link href="/docs#safety">Read the full safety notes</Link></p>
        </div>
      </section>

      {/* 9. Where it works */}
      <section className="section">
        <div className="col">
          <div className="section-head">
            <h2>Where it works</h2>
            <p className="lede">Tokenized stocks aren&apos;t offered everywhere. Where they aren&apos;t, the gift arrives as gold, and the sender sees that before paying.</p>
          </div>
          <CountryCheck initial={country} />
        </div>
      </section>

      {/* 10. Pricing teaser */}
      <section className="section">
        <div className="col">
          <div className="section-head"><h2>What it costs</h2></div>
          <div className="price-row">
            <div className="slip"><h3>Personal</h3><p className="muted">1% of the gift (at least $0.25) plus $0.25 postage. We pay the recipient&apos;s network fees.</p></div>
            <div className="slip"><h3>Registry</h3><p className="muted">$19 per pot, plus 1% on each chip-in. A custom address, a thank-you list and six card designs.</p></div>
            <div className="slip"><h3>Teams</h3><p className="muted">$79 a month for 30 gifts. Upload a list and everyone gets theirs in their own currency.</p></div>
          </div>
          <p style={{ marginTop: 16 }}><Link href="/pricing">See pricing and a worked example</Link></p>
        </div>
      </section>

      {/* 11. FAQ */}
      <section className="section">
        <div className="col">
          <div className="section-head"><h2>Questions people ask</h2></div>
          <div className="faq">
            {FAQ.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p className="muted">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 12. Closing */}
      <section className="section">
        <div className="col closing envelope">
          <div className="inner stack" style={{ justifyItems: "start" }}>
            <h2>Give something that grows.</h2>
            <p className="muted">Send a practice gift now on Solana devnet. It works exactly like the real thing, and it&apos;s free.</p>
            <div className="row">
              <Link href="/send" className="btn btn-primary btn-lg">Send a gift</Link>
              <Link href="/docs" className="btn btn-quiet btn-lg">Read the care booklet</Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

const FAQ: [string, string][] = [
  ["Does the person I give to need a crypto wallet?", "No. They sign in with their email and a wallet is made for them. They never see a seed phrase or a network fee. If they already have Phantom or Solflare, they can use it instead."],
  ["Is it a real share?", "It's a token that tracks the share price, issued by Backed (xStocks) or Ondo under their own terms. It isn't the share itself and carries no voting rights. Gold and Bitcoin tokens are each backed one to one."],
  ["What does it cost the recipient?", "Nothing. Keepsake pays the network fees to open the gift, and one conversion to dollars later on."],
  ["Can the value go down?", "Yes. Over the year to Dec 2 2026, gold fell 14% and Bitcoin 34% in dollars while the S&P 500 rose 8%. Every gift page shows the change since the day it was given, up or down."],
  ["Why does my currency matter?", "Because the gift is priced in dollars underneath. When your currency weakens against the dollar, a dollar-priced gift is worth more in your money, and the other way round. We show both numbers."],
  ["What if I send it to the wrong person?", "You can cancel any gift that hasn't been accepted yet, and the tokens come back to your wallet."],
  ["Who can see my note?", "Only someone with the link. The note is encrypted in your browser with a key from the link; we store only the scrambled text."],
  ["Is this live with real money?", "Not yet. This is a practice round on Solana devnet: real transactions and the real gift program, with practice tokens priced off live mainnet prices."],
];
