import Link from "next/link";
import Attr from "@/components/Attr";
import CurrencyPicker from "@/components/CurrencyPicker";
import Pass, { type PassAsset } from "@/components/Pass";
import HeroStage from "@/components/site/HeroStage";
import { Fold, Icon, SectionHead } from "@/components/site/Ui";
import { viewerFrom, shelf } from "@/lib/views";
import { line, pctOf, fxAtStart, HOMES, getPriceBook, priceIn } from "@/lib/landing";
import { examplePot } from "@/lib/examplePot";
import { OUNCE_GRAMS } from "@/lib/amount";
import { formatFiat, formatPct, fiatName } from "@/lib/fiat";
import { store } from "@/lib/store";
import { publicPots } from "@/lib/pots";
import { basketById } from "@/lib/catalogue";
import { explorer } from "@/lib/solana/relayer";

export const revalidate = 300;

const GIVEN_USD = 25;
const FOUR = [
  { asset: "sp" as PassAsset, basket: "sp500", cg: "sp500-xstock", title: "A slice of America", blurb: "The 500 biggest US companies in one holding, the same bet a pension fund makes." },
  { asset: "nv" as PassAsset, basket: "nvidia", cg: "nvidia-xstock", title: "A share of NVIDIA", blurb: "A piece of the chip maker behind most AI computers." },
  { asset: "gold" as PassAsset, basket: "gold", cg: "tether-gold-tokens", title: "A little gold", blurb: "Real gold in a vault, split into tiny pieces." },
  { asset: "btc" as PassAsset, basket: "bitcoin", cg: "coinbase-wrapped-btc", title: "Some Bitcoin", blurb: "The first digital currency. Volatile, and the page says so." },
];

const dayLabel = (iso?: string) => (iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "a year ago");
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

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
  const givenOn = dayLabel(fourLines[0].givenOn);
  const converted = fourLines[0].converted ? "No local price history: shown as the dollar change at today's rate" : null;
  const fx = fxAtStart(fourLines[0], usd) ?? 1; // fiat per dollar on the first day
  const given = GIVEN_USD * fx;
  const ex = await examplePot();
  const potLine = ex ? await line("tether-gold-tokens", "usd", 60).catch(() => null) : null;
  const [gifts, pots] = await Promise.all([
    store.listGifts({ limit: 12 }).catch(() => []),
    publicPots(6),
  ]);
  // Show a varied set: one of each basket and state first, then the newest.
  const pool = gifts.filter((g) => !g.demo);
  const seen = new Set<string>();
  const varied = pool.filter((g) => { const k = `${g.basket}:${g.kind}:${g.openSig ? "o" : g.cancelSig ? "c" : g.unlockTs * 1000 > Date.now() ? "s" : "w"}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const proof = [...varied, ...pool.filter((g) => !varied.includes(g))].slice(0, 5);
  const pot = pots[0];
  const goldOz = priceIn(book, "tether-gold-tokens", "usd");
  const goldG = goldOz ? GIVEN_USD / (goldOz / OUNCE_GRAMS) : null;
  const rateNow = (() => { const a = priceIn(book, "usd-coin", fiat), b = priceIn(book, "usd-coin", "usd"); return a && b ? a / b : fx; })();
  const inr = pctOf(homeLines.inr), usdPct = pctOf(usd);
  const worth = (l: { values: number[] } | null, g: number) => (l ? g * (l.values[l.values.length - 1] / l.values[0]) : null);

  return (
    <>
      {/* 1. Hero */}
      <section className="k-hero">
        <div className="wide k-hero-grid">
          <div className="k-hero-top">
            <h1>Give a slice of something real.</h1>
            <p className="lede">
              Send the S&amp;P 500, gold or Bitcoin as a gift link. They open it on their phone and see what it is worth in their own currency. The person opening needs no crypto knowledge at all.
            </p>
            <div className="k-cta">
              <Link href="/send" className="btn btn-lg">Send a gift</Link>
              <Link href="/time-machine" className="btn btn-lg btn-quiet">Try the gift time machine</Link>
            </div>
          </div>
          <div className="k-hero-stage">
            <HeroStage
              fiat={fiat}
              forLine={`${formatFiat(given, fiat)} given on ${givenOn}`}
              passes={[
                { asset: "sp", values: fourLines[0].values, times: fourLines[0].times, given },
                { asset: "gold", values: fourLines[2].values, times: fourLines[2].times, given },
                { asset: "btc", values: fourLines[3].values, times: fourLines[3].times, given },
              ]}
            />
          </div>
          <div className="k-hero-bot">
            <p className="k-hero-note">
              No wallet yet? <Link href="/try">Make a practice gift in 30 seconds</Link>, or <Link href="/g/sample">open a sample gift</Link>. A real sender pays from a Solana wallet with USDC; today everything runs on practice tokens, so nothing is charged.
            </p>
            <div className="k-hero-cur"><CurrencyPicker value={fiat} /></div>
          </div>
        </div>
      </section>

      {/* 2. What makes it easy */}
      <section className="k-band">
        <div className="wide k-facts">
          {[
            ["globe", "Their own currency", `Every gift is priced in 73 currencies, so rupees, dirhams, pounds and naira all read naturally.`],
            ["lock", "Sealed until the day", "Pick a date. The gift stays shut until then. The sender can still take it back until it is accepted."],
            ["shield", "A checked token", "The token Keepsake picks is checked against Coingecko's issuer listing, and one that does not match is dropped."],
            ["chart", "Honest ups and downs", "The gift page shows the real number, up or down, and never hides a fall."],
          ].map(([i, t, d]) => (
            <div key={t} className="k-fact">
              <span className="k-ico"><Icon name={i as "globe"} /></span>
              <h2>{t}</h2>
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
                <div className="k-field"><span>Your gift link</span><span className="k-chip">Copy</span></div>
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
            This is what {formatFiat(given, fiat)} given on {givenOn} would be worth today in {cur}.{converted ? ` ${converted}.` : ""} The line is the real daily price. Prices fall as well as rise, and every card shows both.
          </SectionHead>
          <div className="k-inside">
            {FOUR.map((f, i) => {
              const l = fourLines[i];
              const p = pctOf(l);
              const it = items.find((x) => x.basket.id === f.basket);
              return (
                <article key={f.asset} className="k-card">
                  <Pass asset={f.asset} name={f.title.replace("A slice of America", "S&P 500").replace("A share of NVIDIA", "NVIDIA").replace("A little gold", "Gold").replace("Some Bitcoin", "Bitcoin")} values={l.values} times={l.times} fiat={fiat} given={given} forLine={`${formatFiat(given, fiat)} on ${givenOn}`} />
                  <div>
                    <h3>{f.title}<span className={p != null && p >= 0 ? "pos" : "neg"}>{formatPct(p)}</span></h3>
                    <p>{f.blurb}{f.basket === "gold" && goldG != null && ` ${formatFiat(GIVEN_USD, "usd")} of it is about ${goldG < 1 ? goldG.toFixed(2) : goldG.toFixed(1)} g.`}</p>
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

      {/* 6. Same gift, four homes */}
      <section className="k-sec" id="homes">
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
                    from {formatFiat(g, h.cur, { whole: true })} given on {dayLabel(l.givenOn)}, <span className={p != null && p >= 0 ? "pos" : "neg"}>{formatPct(p)}</span>
                  </p>
                </article>
              );
            })}
          </div>
          <div className="k-cta" style={{ marginTop: 24 }}><Link href="/time-machine" className="btn btn-quiet">See your own: the gift time machine</Link></div>
          <Attr at={book.fetchedAt} />
        </div>
      </section>

      {/* 7. Group pots */}
      <section className="k-sec alt" id="pots">
        <div className="wide k-two">
          <div>
            <SectionHead title="One pot for the whole guest list">
              Priya is organising her sister&apos;s wedding. Guests in Pune, Dubai, London and Lagos chip in to one pot, and each of them sees the total in their own money.
            </SectionHead>
            {ex ? (
              <>
                <div className="k-wall">
                  {ex.recent.map((c, i) => (
                    <div key={i}><span>{c.name}<small>{c.team ? "Sample guest (made by the Keepsake team)" : "Practice guest"}</small></span><b>{formatFiat(c.usd, "usd")}</b></div>
                  ))}
                </div>
                {ex.goalUsd ? <div className="k-bar" role="img" aria-label={`${Math.round(Math.min(100, (ex.totalUsd / ex.goalUsd) * 100))} percent of the goal`}><i style={{ width: `${Math.min(100, (ex.totalUsd / ex.goalUsd) * 100)}%` }} /></div> : null}
                <div className="k-potmeta"><span>{ex.guests} {ex.guests === 1 ? "guest" : "guests"} so far</span><span>{formatFiat(ex.totalUsd, "usd")}{ex.goalUsd ? ` of a ${formatFiat(ex.goalUsd, "usd")} goal` : ""}</span></div>
              </>
            ) : null}
            <div className="k-cta" style={{ marginTop: 22 }}>
              <Link href="/pot/new" className="btn">Start a group pot</Link>
              {pot && <Link href={`/pot/${pot.slug}`} className="btn btn-quiet">See a live pot</Link>}
            </div>
          </div>
          {ex && potLine && potLine.values.length > 4 ? <Pass asset="gold" name="Gold pot" pill="Pot" values={potLine.values} times={potLine.times} fiat="usd" given={ex.totalUsd} forLine={ex.names} /> : null}
        </div>
      </section>

      {/* 8. Proof and try */}
      <section className="k-sec" id="proof">
        <div className="wide">
          <SectionHead title="Latest practice gifts on devnet">
            These are the newest practice gifts on Solana&apos;s test network, made with practice tokens by the Keepsake team and by anyone trying the app. Each line links to its record on Solana Explorer, so you can check it without trusting us.
          </SectionHead>
          <div className="k-two top">
            <div className="k-proof">
              {proof.length === 0 ? (
                <div className="k-proof-empty">
                  <p>The first gifts are being made. Meanwhile, open the live sample, or check the gift program on Explorer.</p>
                  <div className="k-cta"><Link href="/g/sample" className="btn">Open the sample gift</Link></div>
                </div>
              ) : (
                <ul className="k-plist">
                  {proof.map((g) => {
                    const b = basketById(g.basket);
                    const st = g.openSig ? ["Opened", "done"] : g.cancelSig ? ["Cancelled", "off"] : g.unlockTs * 1000 > Date.now() ? ["Sealed", "lock"] : g.kind === "pot" ? ["Taking chip-ins", "wait"] : ["Waiting", "wait"];
                    const sig = g.openSig ?? g.createSig;
                    const local = g.usdAtGift ? formatFiat(g.usdAtGift * rateNow, fiat) : null;
                    return (
                      <li key={g.address}>
                        <span className={`k-dot ${st[1]}`} aria-hidden="true" />
                        <span className="k-pl-main"><b>{g.kind === "pot" ? "Pot of " : ""}{cap(b?.short ?? g.basket)}</b><small>{local ? `${local} · ` : ""}{g.symbol ? `${g.symbol} · ` : ""}{new Date(g.createdTs * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}</small></span>
                        <span className={`k-status ${st[1]}`}>{st[0]}{st[1] === "lock" ? ` until ${new Date(g.unlockTs * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}` : ""}</span>
                        <a className="k-sig" href={explorer("tx", sig)} target="_blank" rel="noreferrer" aria-label={`View ${st[0].toLowerCase()} gift on Explorer`}>{sig.slice(0, 4)}…{sig.slice(-4)}</a>
                      </li>
                    );
                  })}
                </ul>
              )}
              {pot && (
                <p className="small muted" style={{ marginTop: 16 }}>
                  A practice pot, seeded with practice guests: <Link href={`/pot/${pot.slug}`}>{pot.names}</Link>, {pot.chips.length} {pot.chips.length === 1 ? "chip-in" : "chip-ins"} so far.
                </p>
              )}
            </div>
            <div id="try">
              <h3 style={{ marginTop: 0 }}>Try it without a wallet</h3>
              <p className="muted">Thirty seconds, nothing to install and nothing to pay. We make a practice gift for you and open it in a second step, so you see both sides.</p>
              <ol className="k-tsteps">
                <li><b>Make a gift.</b><span>Pick the S&amp;P 500 and an amount. A practice wallet is made for you on this device.</span></li>
                <li><b>Copy its link.</b><span>This is what the person you give to would receive in a message.</span></li>
                <li><b>Open it.</b><span>The card engraves its line, counts up and shows what it is worth in your currency.</span></li>
              </ol>
              <div className="k-cta" style={{ marginTop: 18 }}><Link href="/try" className="btn btn-lg">Try it now</Link><Link href="/safety#practice" className="btn btn-lg btn-quiet">What practice means</Link></div>
            </div>
          </div>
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
              ["lock", "The vault only opens after the date", "The date is checked by the Solana network, not by our server, so it cannot be opened early."],
              ["key", "Only the link opens it", "The key lives in the part of the link after the # sign, which is never sent to us."],
              ["swap", "The sender can cancel until it is accepted", "Until the person accepts the gift, the sender can take it back in full. After that it is theirs."],
              ["pot", "A pot organiser stays in control", "The organiser can close a pot and refund every guest. Guests are told who that is."],
              ["shield", "Token issuers have powers too", "The companies behind a stock or gold token can pause, freeze or move it. That is true of every tokenized stock, and we say so on the gift."],
              ["user", "We can still upgrade the program", "The upgrade key is a 2-of-3 multisig, but one developer holds all three keys. Before real money, the signers must be separate people. Until then, treat this as a prototype."],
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
              ["The guard", "Coingecko's issuer map must match the token's address, or that token is dropped from the choice."],
              ["The receipt", "Prices from several sources are compared and hashed, and the hash is written next to the gift."],
            ].map(([t, d]) => (
              <li key={t}><h3>{t}</h3><p>{d}</p></li>
            ))}
          </ol>
        </div>
      </section>

      {/* 13. FAQ */}
      <section className="k-sec alt" id="faq">
        <div className="wide">
          <SectionHead title="Questions people ask first" center />
          <p className="k-pricestrip">The person you give to never pays. You pay 1% of the gift (at least $0.25) plus $0.25 postage, or a planned $19 for a wedding pot (there is no checkout yet). Everything is free in practice mode. <Link href="/pricing">See a worked example</Link>.</p>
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
