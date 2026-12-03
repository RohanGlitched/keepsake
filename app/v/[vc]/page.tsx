import Link from "next/link";
import Attr from "@/components/Attr";
import CurrencyPicker from "@/components/CurrencyPicker";
import Pass, { type PassAsset } from "@/components/Pass";
import HeroStage from "@/components/site/HeroStage";
import PhoneDemo from "@/components/site/PhoneDemo";
import { Fold, Icon, SectionHead } from "@/components/site/Ui";
import { viewerFrom, shelf } from "@/lib/views";
import { line, pctOf, fxAtStart, HOMES, getPriceBook } from "@/lib/landing";
import { formatFiat, formatPct, fiatName } from "@/lib/fiat";
import { store } from "@/lib/store";
import { basketById } from "@/lib/catalogue";
import { explorer } from "@/lib/solana/relayer";

export const revalidate = 300;

const GIVEN_USD = 25;
const FOUR = [
  { asset: "sp" as PassAsset, basket: "sp500", cg: "sp500-xstock", title: "A slice of America", blurb: "The 500 biggest US companies in one holding, the same bet a pension fund makes." },
  { asset: "nv" as PassAsset, basket: "nvidia", cg: "nvidia-xstock", title: "A share of NVIDIA", blurb: "A piece of the chip maker behind most AI computers." },
  { asset: "gold" as PassAsset, basket: "gold", cg: "tether-gold-tokens", title: "A little gold", blurb: "Real gold in a vault, split into tiny pieces. A gift is a few grams." },
  { asset: "btc" as PassAsset, basket: "bitcoin", cg: "coinbase-wrapped-btc", title: "Some Bitcoin", blurb: "The first digital currency. Volatile, and the page says so." },
];

export default async function Home({ params }: { params: Promise<{ vc: string }> }) {
  const { fiat, country } = viewerFrom((await params).vc);
  const cur = fiatName(fiat);
  const homeCurs = Array.from(new Set(["usd", ...HOMES.map((h) => h.cur)]));
  const [{ items, book }, usd, ...rest] = await Promise.all([
    shelf(fiat, country),
    line("sp500-xstock", "usd"),
    ...FOUR.map((f) => line(f.cg, fiat)),
    ...homeCurs.map((c) => line("sp500-xstock", c)),
  ]);
  const fourLines = rest.slice(0, FOUR.length);
  const homeLines = Object.fromEntries(homeCurs.map((c, i) => [c, rest[FOUR.length + i]]));
  const fx = fxAtStart(fourLines[0], usd) ?? 1; // fiat per dollar on the first day
  const given = GIVEN_USD * fx;
  const phoneSeries = Object.fromEntries(["inr", "aed", "gbp", "ngn", "usd"].map((c) => [c, homeLines[c]]));
  const [gifts, pots] = await Promise.all([
    store.listGifts({ limit: 12 }).catch(() => []),
    store.listPots(6).then((p) => p.filter((x) => x.listed)).catch(() => []),
  ]);
  const proof = gifts.filter((g) => !g.demo).slice(0, 4);
  const pot = pots[0];
  const inr = pctOf(homeLines.inr), usdPct = pctOf(usd);
  const worth = (l: { values: number[] } | null, g: number) => (l ? g * (l.values[l.values.length - 1] / l.values[0]) : null);

  return (
    <>
      {/* 1. Hero */}
      <section className="k-hero">
        <div className="wide k-hero-grid">
          <div className="k-hero-copy">
            <h1>Give a slice of something real.</h1>
            <p className="lede">
              Send the S&amp;P 500, gold or Bitcoin as a gift link. They open it on their phone and see what it is worth in their own currency. No crypto knowledge needed.
            </p>
            <div className="k-cta">
              <Link href="/send" className="btn btn-lg">Send a gift</Link>
              <Link href="/g/sample" className="btn btn-lg btn-quiet">Open a sample gift</Link>
            </div>
            <p className="k-hero-note">
              No wallet yet? <Link href="/try">Try the whole thing in 30 seconds</Link>.
            </p>
            <div className="k-hero-cur"><CurrencyPicker value={fiat} /></div>
          </div>
          <HeroStage
            fiat={fiat}
            forLine={`${formatFiat(given, fiat)} given a year ago`}
            passes={[
              { asset: "sp", values: fourLines[0].values, times: fourLines[0].times, given },
              { asset: "gold", values: fourLines[2].values, times: fourLines[2].times, given },
              { asset: "btc", values: fourLines[3].values, times: fourLines[3].times, given },
            ]}
          />
        </div>
      </section>

      {/* 2. What makes it easy */}
      <section className="k-band">
        <div className="wide k-facts">
          {[
            ["globe", "Their own currency", `Every gift is priced in 73 currencies, so rupees, dirhams, pounds and naira all read naturally.`],
            ["lock", "Sealed until the day", "Pick a date. The gift stays shut until then, even for you."],
            ["shield", "A checked token", "Before anything is sent, the token is checked against Coingecko. Fakes are refused."],
            ["chart", "Honest ups and downs", "The gift page shows the real number, up or down, and never hides a fall."],
          ].map(([i, t, d]) => (
            <div key={t} className="k-fact">
              <span className="k-ico"><Icon name={i as "globe"} /></span>
              <h3>{t}</h3>
              <p>{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. How it works */}
      <section className="k-sec" id="how">
        <div className="wide">
          <SectionHead title="Three steps, and the person you give to does one of them">
            You pick and send. They tap a link. The vault, the token and the currency are handled in between.
          </SectionHead>
          <div className="k-steps">
            <article className="tile">
              <div className="k-mini" aria-label="Choosing what is inside">
                {FOUR.map((f, i) => {
                  const p = pctOf(fourLines[i]);
                  const sw = { sp: "linear-gradient(135deg,#16256b,#6e90ff)", nv: "linear-gradient(135deg,#0f7a55,#8debc0)", gold: "linear-gradient(135deg,#9c7121,#f8e7a9)", btc: "linear-gradient(135deg,#f46a0c,#ffc25e)" }[f.asset as "sp"];
                  return (
                    <div key={f.asset} className={`k-row${i === 0 ? " on" : ""}`}>
                      <span className="k-sw" style={{ background: sw }} />
                      {f.title.replace("A slice of America", "S&P 500").replace("A share of NVIDIA", "NVIDIA").replace("A little gold", "Gold").replace("Some Bitcoin", "Bitcoin")}
                      <b className={p != null && p >= 0 ? "pos" : "neg"}>{formatPct(p)}</b>
                    </div>
                  );
                })}
              </div>
              <div><h3>Pick what is inside</h3><p>Plain choices: the S&amp;P 500, a single stock, gold, Bitcoin or dollars. Type an amount in your own currency.</p></div>
            </article>
            <article className="tile">
              <div className="k-mini" aria-label="Sending a gift">
                <div className="k-field"><span>keepsake.gift/g/7HqT2m</span><span className="k-chip">Copy</span></div>
                <div className="k-chips"><span className="k-chip">$25</span><span className="k-chip">Sealed until a date you choose</span></div>
                <div className="k-row card"><Icon name="qr" />A QR for the invitation</div>
                <div className="k-row card"><Icon name="print" />A printed card</div>
              </div>
              <div><h3>Send a link or a card</h3><p>Write a note, choose a date to open, and share the link in a message, as a QR or on a printed card.</p></div>
            </article>
            <article className="tile">
              <div className="k-mini" style={{ padding: 14 }}>
                <Pass asset="sp" values={fourLines[0].values} times={fourLines[0].times} fiat={fiat} given={given} forLine="For Meera, from Priya" />
              </div>
              <div><h3>They open it, in their money</h3><p>They tap the link and press one button. We set up a place to hold it on their phone. No app, no fee, and no word to learn first.</p></div>
            </article>
          </div>
        </div>
      </section>

      {/* 4. What you can give */}
      <section className="k-sec alt" id="passes">
        <div className="wide">
          <SectionHead title="Four things you can give, each with its own look">
            This is what {formatFiat(given, fiat)} given a year ago would be worth today in {cur}. The line is the real daily price. Prices fall as well as rise, and every card shows both.
          </SectionHead>
          <div className="k-inside">
            {FOUR.map((f, i) => {
              const l = fourLines[i];
              const p = pctOf(l);
              const it = items.find((x) => x.basket.id === f.basket);
              return (
                <article key={f.asset} className="k-card">
                  <Pass asset={f.asset} name={f.title.replace("A slice of America", "S&P 500").replace("A share of NVIDIA", "NVIDIA").replace("A little gold", "Gold").replace("Some Bitcoin", "Bitcoin")} values={l.values} times={l.times} fiat={fiat} given={given} forLine={`${formatFiat(given, fiat)} a year ago`} />
                  <div>
                    <h3>{f.title}<span className={p != null && p >= 0 ? "pos" : "neg"}>{formatPct(p)}</span></h3>
                    <p>{f.blurb}</p>
                    {it && (
                      <Fold summary="Which token is this?">
                        <p>{basketById(f.basket)?.what}</p>
                        <p><strong>The pick.</strong> {it.line}{it.receiptHash && <> <Link href={`/r/${it.receiptHash}`}>See a sample receipt</Link></>}</p>
                      </Fold>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          <Attr at={book.fetchedAt} gt />
        </div>
      </section>

      {/* 5. What the guest sees */}
      <section className="k-sec" id="guest">
        <div className="wide k-two top">
          <div>
            <SectionHead title="What they see on their phone">
              One screen, one button, and an amount big enough to read at a glance. The sample phone is live: tap Opened, then try the currency chips.
            </SectionHead>
            <ul className="k-list">
              {[
                ["lock", "Sealed until the date.", "Until then the gift sits in a vault the chain keeps shut. The sender can still cancel until the person accepts it."],
                ["globe", "Their own currency.", "Switch between five currencies on the phone and watch the same gift re-price."],
                ["shield", "A checked token.", "The gift page says which token it is and why it was picked, in one line."],
                ["wave", "The real price line.", "Drag a finger across the card to read the value on any day of the year."],
              ].map(([i, b, t]) => (
                <li key={b}><Icon name={i as "lock"} /><span><strong>{b}</strong> {t}</span></li>
              ))}
            </ul>
            <p className="small faint" style={{ marginTop: 18 }}>
              A $50 gift made a year ago, shown in the recipient&apos;s currency. Sample figures use live Coingecko history.
            </p>
          </div>
          <PhoneDemo series={phoneSeries} usd={50} why="The S&P 500 gift is held as a token that follows the index. Keepsake checks it against Coingecko before every gift." />
        </div>
      </section>

      {/* 6. Same gift, four homes */}
      <section className="k-sec alt" id="homes">
        <div className="wide">
          <SectionHead title="One gift, four homes">
            Priya gives {formatFiat(50, "usd")} of the S&amp;P 500. Four people open it on the same day, and each reads it in the money they spend.
            {inr != null && usdPct != null && ` In rupees the year was ${formatPct(inr)}, in dollars ${formatPct(usdPct)}. The gap is the rupee moving, and the gift page says so.`}
          </SectionHead>
          <div className="k-homes">
            {HOMES.map((h) => {
              const l = homeLines[h.cur];
              const g = (50 / usd.values[0]) * l.values[0];
              const w = worth(l, g);
              const p = pctOf(l);
              return (
                <article key={h.cur} className="k-home">
                  <div className="k-home-top"><h3>{h.person} in {h.city}</h3><span className="k-chip sm">{h.name}</span></div>
                  <div className="k-big" aria-label={`Worth ${formatFiat(w, h.cur, { whole: true })}`}>{formatFiat(w, h.cur, { whole: true })}</div>
                  <p className="k-home-sub">
                    from {formatFiat(g, h.cur, { whole: true })} given a year ago, <span className={p != null && p >= 0 ? "pos" : "neg"}>{formatPct(p)}</span>
                  </p>
                </article>
              );
            })}
          </div>
          <Attr at={book.fetchedAt} />
        </div>
      </section>

      {/* 7. Group pots */}
      <section className="k-sec" id="pots">
        <div className="wide k-two">
          <div>
            <SectionHead title="One pot for the whole guest list">
              Priya is organising her sister&apos;s wedding. Guests in Pune, Dubai, London and Lagos chip in to one pot, and each of them sees the total in their own money.
            </SectionHead>
            <div className="k-wall">
              {[["Rhea, Dubai", "chipped in", "$50.00"], ["Tom, London", "chipped in", "$25.00"], ["Ada, Lagos", "chipped in", "$25.00"], ["Aarav, Pune", "chipped in", "$20.00"]].map(([n, , a]) => (
                <div key={n}><span>{n}<small>Sample guest</small></span><b>{a}</b></div>
              ))}
            </div>
            <div className="k-bar" role="img" aria-label="Sample pot, 68 percent of the way to its goal"><i style={{ width: "68%" }} /></div>
            <div className="k-potmeta"><span>4 sample guests so far</span><span>68% of the goal</span></div>
            <div className="k-cta" style={{ marginTop: 22 }}>
              <Link href="/pot/new" className="btn">Start a group pot</Link>
              {pot && <Link href={`/pot/${pot.slug}`} className="btn btn-quiet">See a live pot</Link>}
            </div>
          </div>
          <Pass asset="sp" name="S&P 500" pill="Pot" values={homeLines.usd.values} times={homeLines.usd.times} fiat="usd" given={115} forLine="Meera and Arjun's first portfolio" />
        </div>
      </section>

      {/* 8. Proof */}
      <section className="k-sec alt" id="proof">
        <div className="wide">
          <SectionHead title="Real gifts, on Solana's test network">
            Every gift made here is a real transaction on Solana devnet, the network used for testing. Each line links to its record on Solana Explorer, so you can check it without trusting us.
          </SectionHead>
          <div className="k-proof">
            {proof.length === 0 ? (
              <div className="k-proof-empty">
                <p>The first gifts are being made. Meanwhile, open the live sample, or check the gift program on Explorer.</p>
                <div className="k-cta"><Link href="/g/sample" className="btn">Open the sample gift</Link></div>
              </div>
            ) : (
              <table className="data-table">
                <thead><tr><th>Gift</th><th>Made</th><th>Status</th><th>Record</th></tr></thead>
                <tbody>
                  {proof.map((g) => {
                    const b = basketById(g.basket);
                    const st = g.openSig ? "Opened" : g.cancelSig ? "Cancelled" : g.unlockTs * 1000 > Date.now() ? "Sealed until " + new Date(g.unlockTs * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : g.kind === "pot" ? "Pot open" : "Waiting to be opened";
                    return (
                      <tr key={g.address}>
                        <td data-label="Gift">{g.kind === "pot" ? "A pot of " : "A gift of "}{b?.short ?? g.basket}</td>
                        <td data-label="Made">{new Date(g.createdTs * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                        <td data-label="Status">{st}</td>
                        <td data-label="Record"><a href={explorer("tx", g.openSig ?? g.createSig)} target="_blank" rel="noreferrer">View on Explorer</a></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {pot && (
              <p className="small muted" style={{ marginTop: 16 }}>
                A live pot: <Link href={`/pot/${pot.slug}`}>{pot.names}</Link>, {pot.chips.length} {pot.chips.length === 1 ? "chip-in" : "chip-ins"} so far.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* 9. Try without a wallet */}
      <section className="k-sec" id="try">
        <div className="wide k-try">
          <div>
            <SectionHead title="Try it without a wallet">
              Thirty seconds, nothing to install and nothing to pay. We make a practice gift for you and open it in a second step, so you see both sides.
            </SectionHead>
            <div className="k-cta"><Link href="/try" className="btn btn-lg">Try it now</Link><Link href="/safety#practice" className="btn btn-lg btn-quiet">What practice means</Link></div>
          </div>
          <ol className="k-tsteps">
            <li><b>Make a gift.</b><span>Pick the S&amp;P 500 and an amount. A practice wallet is made for you on this device.</span></li>
            <li><b>Copy its link.</b><span>This is what the person you give to would receive in a message.</span></li>
            <li><b>Open it.</b><span>The card engraves its line, counts up and shows what it is worth in your currency.</span></li>
          </ol>
        </div>
      </section>

      {/* 10. Safety, honestly */}
      <section className="k-sec alt" id="safety">
        <div className="wide">
          <SectionHead title="Who can do what with a gift">
            We would rather tell you the limits than hide them. Here is the full list, in plain words, and a longer page for the details.
          </SectionHead>
          <div className="k-safe">
            {[
              ["lock", "The vault only opens after the date", "The date is checked by the Solana network, not by our server, so nobody can open early."],
              ["key", "Only the link opens it", "The key lives in the part of the link after the # sign, which is never sent to us."],
              ["swap", "The sender can cancel until it is accepted", "Until the person accepts the gift, the sender can take it back in full. After that it is theirs."],
              ["pot", "A pot organiser stays in control", "The organiser can close a pot and refund every guest. Guests are told who that is."],
              ["shield", "Token issuers have powers too", "The companies behind a stock or gold token can pause, freeze or move it. That is true of every tokenized stock, and we say so on the gift."],
              ["user", "We can still upgrade the program", "Today one Keepsake key can replace the program. Before real money, that moves to a lock or a shared key. Until then, treat this as a prototype."],
            ].map(([i, t, d]) => (
              <article key={t} className="tile">
                <span className="k-ico"><Icon name={i as "lock"} /></span>
                <h3>{t}</h3>
                <p>{d}</p>
              </article>
            ))}
          </div>
          <div className="k-cta" style={{ marginTop: 28 }}><Link href="/safety" className="btn btn-quiet">Read the full safety page</Link></div>
        </div>
      </section>

      {/* 11. What Coingecko does here */}
      <section className="k-sec" id="data">
        <div className="wide k-two top">
          <div>
            <SectionHead title="What Coingecko does inside Keepsake">
              Keepsake is a gifting app. Coingecko is why it can show a true number, in any currency, and refuse a fake token. Five jobs, each one visible on the gift.
            </SectionHead>
            <Fold summary="See the exact Coingecko endpoints">
              <ul className="k-endpoints">
                <li><code>/simple/price</code> live value across currencies</li>
                <li><code>/coins/&#123;id&#125;/market_chart</code> the engraved line, per currency</li>
                <li><code>/rwas/&#123;id&#125;</code> which issuers&apos; tokens exist for one asset</li>
                <li><code>/coins/&#123;id&#125;/tickers</code> venue prices for the receipt</li>
                <li><code>/onchain/networks/solana/tokens/&#123;mint&#125;</code> token details for the guard</li>
              </ul>
              <p><Link href="/docs/data">Full list with limits and call counts</Link></p>
            </Fold>
            <Attr at={book.fetchedAt} gt />
          </div>
          <ol className="k-jobs">
            {[
              ["The price", "Live value in 73 currencies from one call, so a rupee gift and a dirham gift always agree."],
              ["The history", "365 daily prices become the engraved line on every card, and the year-ago comparison."],
              ["Your currency", "The same history is asked for in the guest's own currency, so a currency move never hides inside a gain."],
              ["The guard", "Coingecko's issuer map must match the token's address, or the gift cannot be sent."],
              ["The receipt", "Prices from several sources are compared and hashed, and the hash is written next to the gift."],
            ].map(([t, d]) => (
              <li key={t}><h3>{t}</h3><p>{d}</p></li>
            ))}
          </ol>
        </div>
      </section>

      {/* 12. Pricing */}
      <section className="k-sec alt" id="pricing">
        <div className="wide">
          <SectionHead title="Pricing that is easy to read">The person you give to never pays. You pay a small fee on the gift, or a flat price for a wedding pot. Everything is free during practice mode.</SectionHead>
          <div className="k-prices">
            <article className="tile"><h3>One gift</h3><p>For a birthday, a Diwali, a first salary.</p><div className="k-price">1%<small>+ $0.25 postage</small></div><ul className="k-ticks"><li>Every basket</li><li>Sealed until a date</li><li>Link, QR and printed card</li></ul></article>
            <article className="tile hi"><h3>Wedding pot</h3><p>One link and one QR for the invitation.</p><div className="k-price">$19<small>per pot</small></div><ul className="k-ticks"><li>Guests chip in in their own currency</li><li>A public wall of notes</li><li>Opens on the wedding day</li></ul></article>
            <article className="tile"><h3>Teams</h3><p>For companies marking anniversaries.</p><div className="k-price">$79<small>a month, later</small></div><ul className="k-ticks"><li>Upload a list</li><li>Country rules handled</li><li>Coming after the beta</li></ul></article>
          </div>
          <div className="k-cta" style={{ marginTop: 24 }}><Link href="/pricing" className="btn btn-quiet">See a worked example</Link></div>
        </div>
      </section>

      {/* 13. FAQ */}
      <section className="k-sec" id="faq">
        <div className="wide">
          <SectionHead title="Questions people ask first" center />
          <div className="k-faq">
            <details><summary>Do I need a crypto wallet to open a gift?</summary><p>No. Keepsake sets up a place to hold the gift on the phone you open it on. The person sending needs a Solana wallet today, which is the one part we have not made simpler yet.</p></details>
            <details><summary>Is this real money?</summary><p>Not yet. Keepsake runs in practice mode on Solana&apos;s test network, using look-alike tokens priced from live Coingecko data. Nothing is charged and nothing real is held.</p></details>
            <details><summary>What if the price falls before they open it?</summary><p>Then the card shows the lower number. A gift is a slice of a real asset, not a fixed amount, and the page says so plainly.</p></details>
            <details><summary>Can the sender take it back?</summary><p>Yes, in full, until the person accepts it. After that, it belongs to them.</p></details>
            <details><summary>Why does the S&amp;P 500 gift show a token name?</summary><p>The gift is held as a token that follows the index, made by a company that holds the real shares. The name appears only in the details fold, never in the way.</p></details>
            <details><summary>What if the person lives somewhere stocks are not allowed?</summary><p>Some issuers do not allow holders in certain countries. Keepsake checks the country before you send and offers another basket, like gold, if needed.</p></details>
          </div>
        </div>
      </section>

      {/* 14. Final call */}
      <section className="k-final">
        <div className="wide">
          <div className="k-box">
            <h2>Give someone a first slice of the market</h2>
            <p>Practice mode is free. It takes about two minutes to send a gift.</p>
            <div className="k-cta" style={{ justifyContent: "center" }}>
              <Link href="/send" className="btn btn-lg btn-white">Send a gift</Link>
              <Link href="/try" className="btn btn-lg k-btn-glass">Try it without a wallet</Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
