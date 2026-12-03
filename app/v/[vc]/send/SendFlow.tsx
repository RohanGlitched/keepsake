"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { deviceWallet, hasPhantom, phantomWallet, short, type GiftWallet } from "@/lib/wallet";
import { COUNTRIES, countryName, fiatForCountry, fiatName, formatFiat } from "@/lib/fiat";
import { formatTokenAmount } from "@/lib/amount";
import type { AssetFamily } from "@/lib/catalogue";
import { assetForBasket, ASSET_META, MarkGlyph } from "@/components/Pass";
import { OCCASIONS, occasionById, PLAIN, PRACTICE_LINE } from "@/components/flows/copy";
import { STEP_LABELS, STEP_ORDER, wrapGift, type Step, type Wrapped } from "@/components/flows/wrapGift";
import SharePanel from "@/components/flows/SharePanel";
import Details from "@/components/flows/Details";
import IssuerNote from "@/components/flows/IssuerNote";
import { generatePassphrase, passphraseProblem } from "@/lib/crypto/claim-key";
import CapabilityBanner from "@/components/flows/CapabilityBanner";
import "@/components/flows/flows.css";

type B = { id: string; plain: string; short: string; family: AssetFamily; price: number | null; practice: boolean };
type Quote = {
  basket: string; requested: string; eligibility: { ok: boolean; reason?: string; swapTo?: string }; chosen: string | null; line: string | null; receiptHash: string | null;
  tokenAmount: number | null; fees: { feeUsd: number; postageUsd: number; totalUsd: number }; recipientFiat: { code: string; rate: number | null; amount: number | null };
  practice: { available: boolean; symbol?: string };
};

const STEPS = ["Occasion", "What", "How much", "Who", "Card", "When", "Wrap"];
const FIN = ["sp", "gold", "nv"] as const;
const FIN_COLOR: Record<string, string> = { sp: "#2a47c9", gold: "#e7c56f", btc: "#ff9a2b", nv: "#2fc592", cash: "#1fa3b5" };
const FIN_BG: Record<string, string> = {
  sp: "linear-gradient(135deg,#16256b,#2a47c9 60%,#6e90ff)", gold: "linear-gradient(135deg,#9c7121,#e7c56f 55%,#f8e7a9)", nv: "linear-gradient(135deg,#0f7a55,#2fc592 60%,#8debc0)",
};

export default function SendFlow({ baskets, fiat, country, rate, initialBasket }: { baskets: B[]; fiat: string; country: string; rate: number | null; initialBasket: string; fetchedAt: number }) {
  const [step, setStep] = useState(0);
  const [occasion, setOccasion] = useState("birthday");
  const [basket, setBasket] = useState(initialBasket);
  const [amount, setAmount] = useState(() => String(rate ? Math.round(25 * rate) : 25));
  const [name, setName] = useState("");
  const [rc, setRc] = useState(country);
  const [message, setMessage] = useState("");
  const [from, setFrom] = useState("");
  const [design, setDesign] = useState(0);
  const [pass, setPass] = useState("");
  const [usePass, setUsePass] = useState(false);
  const [seal, setSeal] = useState(false);
  const [sealDate, setSealDate] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [qErr, setQErr] = useState<string | null>(null);
  const [wallet, setWallet] = useState<GiftWallet | null>(null);
  const [phantom, setPhantom] = useState(false);
  const [progress, setProgress] = useState<Step | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<Wrapped | null>(null);

  useEffect(() => setPhantom(hasPhantom()), []);

  const usd = rate ? Number(amount) / rate : Number(amount);
  const amountOk = Number.isFinite(usd) && usd >= 5 && usd <= 100;
  const b = baskets.find((x) => x.id === basket)!;
  const rfiat = fiatForCountry(rc);
  const occ = occasionById(occasion);
  const who = name.trim() || "them";
  const asset = assetForBasket(basket);
  // The dropdown always contains the current country, so the text under it can never disagree with it.
  const countries = useMemo(() => (COUNTRIES.some((c) => c.code === rc) ? COUNTRIES : [{ code: rc, name: countryName(rc) }, ...COUNTRIES]), [rc]);

  useEffect(() => {
    if (!amountOk) { setQuote(null); return; }
    setQErr(null);
    const t = setTimeout(() => {
      fetch(`/api/quote?basket=${basket}&usd=${usd.toFixed(2)}&country=${rc}&fiat=${fiat}&rfiat=${rfiat}`)
        .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error); setQuote(j); })
        .catch((e) => setQErr(e.message || "Live prices are unavailable right now."));
    }, 350);
    return () => clearTimeout(t);
  }, [basket, usd, rc, fiat, rfiat, amountOk]);

  const unlockTs = useMemo(() => (seal && sealDate ? Math.floor(Date.parse(sealDate + "T00:00:00Z") / 1000) : 0), [seal, sealDate]);
  const eligible = !!quote && (quote.eligibility.ok || !!quote.eligibility.swapTo);
  const checks: boolean[] = [true, true, amountOk && !!quote, name.trim().length > 0 && eligible, !usePass || !passphraseProblem(pass), !seal || unlockTs > Date.now() / 1000, true];
  const canNext = checks[step];
  const range = `${formatFiat(Math.ceil(5 * (rate ?? 1)), fiat)} to ${formatFiat(Math.floor(100 * (rate ?? 1)), fiat)}`;
  // Why Continue is off, in words, right above the button.
  const why: (string | null)[] = [
    null, null,
    amountOk ? (quote ? null : qErr ?? "Getting a live price. This takes a second.") : `Pick an amount from ${range}. Gifts are limited to that range while Keepsake is in beta.`,
    !name.trim() ? "Type their first name to go on. It is written on the gift tag." : quote && !eligible ? quote.eligibility.reason ?? "This gift cannot go to that country." : !quote ? "Checking what can be sent there." : null,
    usePass ? passphraseProblem(pass) : null,
    seal && !(unlockTs > Date.now() / 1000) ? "Pick a date after today, or choose Right away." : null,
    null,
  ];
  const reason = canNext ? null : why[step];

  const wrap = async (kind: "device" | "phantom") => {
    setErr(null);
    try {
      const w = kind === "phantom" ? await phantomWallet() : deviceWallet(true)!;
      setWallet(w);
      const out = await wrapGift({
        wallet: w, basket, usd, country: rc, name: name.trim(), from: from.trim(), message: message.trim(), occasion, design, unlockTs, passphrase: usePass ? pass : undefined, basketShort: b.short,
      }, setProgress);
      setDone(out);
      setProgress(null);
    } catch (e) {
      setProgress(null);
      setErr((e as Error).message);
    }
  };

  if (done) return <Done d={done} name={name} wallet={wallet} />;

  const rail = (
    <aside className="fl-rail" aria-label="Gift summary">
      <div className={`pass ${ASSET_META[asset].fin}`} role="img" aria-label={`Preview of the gift pass for ${who}`}>
        <div className="pass-top">
          <span className="pass-brand"><i><MarkGlyph /></i>{ASSET_META[asset].name}</span>
          <span className="pill">Preview</span>
        </div>
        <div className="pass-bot">
          <div>
            <div className="pass-for">{name ? `For ${name}` : "For someone special"}</div>
            <div className="pass-amt" style={{ ["--s" as string]: "0.9" }}>{amountOk ? formatFiat(Number(amount), fiat) : "—"}</div>
          </div>
          <div className="pass-side">{seal && unlockTs > 0 ? <>Opens<small>{new Date(unlockTs * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</small></> : <>{occ.label}</>}</div>
        </div>
      </div>
      <div className="fl-card">
        <p className="muted">of {quote?.eligibility.swapTo ? "gold" : b.short}{name ? `, for ${name}` : ""}</p>
        {quote ? (
          <dl className="fl-kv">
            <dt>Keepsake fee</dt><dd>{formatFiat(quote.fees.feeUsd * (rate ?? 1), fiat)}</dd>
            <dt>Delivery charge</dt><dd>{formatFiat(quote.fees.postageUsd * (rate ?? 1), fiat)}</dd>
            <dt><strong>You pay</strong></dt><dd><strong>{formatFiat(quote.fees.totalUsd * (rate ?? 1), fiat)}</strong></dd>
            <dt>{name || "They"} will see</dt><dd>about {formatFiat(quote.recipientFiat.amount, rfiat)}</dd>
          </dl>
        ) : (
          <p className="small fl-faint">{amountOk ? "Getting a live price…" : "Choose an amount to see the cost."}</p>
        )}
        <p className="small fl-faint">{PRACTICE_LINE} The fee and delivery charge show what the real version will cost.</p>
        <p className="small fl-faint">{PLAIN.postage}</p>
      </div>
      {quote?.line && (
        <div className="fl-card">
          <p className="small"><strong>How we picked it.</strong> {quote.line}</p>
          <Details>
            {quote.chosen && <p className="small">Token used: {quote.chosen}. Several tokens follow the same asset on Solana; we pick the one with the tightest price and deepest trading.</p>}
            {quote.tokenAmount != null && <p className="small">About {formatTokenAmount(quote.tokenAmount)} {quote.chosen} at today&apos;s live price.</p>}
            {quote.receiptHash && <p className="small"><Link href={`/r/${quote.receiptHash}`}>Read the full receipt</Link></p>}
          </Details>
          <p className="attr"><a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a>. <a href="https://www.geckoterminal.com" target="_blank" rel="noreferrer">On-chain data provided by GeckoTerminal</a></p>
        </div>
      )}
    </aside>
  );

  return (
    <div className="fl-send">
      <div className="min0 stack" style={{ gap: 20 }}>
        <CapabilityBanner />
        <div className="stack" style={{ gap: 8 }}>
          <ol className="fl-steps" aria-label="Steps">
            {STEPS.map((s, i) => <li key={s} data-done={i < step} aria-current={i === step ? "step" : undefined}>{s}</li>)}
          </ol>
          <span className="fl-stepname">Step {step + 1} of {STEPS.length}: {STEPS[step]}</span>
        </div>
        <div className="stack" style={{ gap: 20 }}>
          {step === 0 && (
            <>
              <h1>What&apos;s the occasion?</h1>
              <div className="chips" role="group" aria-label="Occasion">
                {OCCASIONS.map((o) => <button key={o.id} className="chip" aria-pressed={occasion === o.id} onClick={() => setOccasion(o.id)}>{o.label}</button>)}
              </div>
              <p className="muted">You send a link by message, or print a card. Whoever opens it sees the gift in their own money. They need to know nothing about crypto.</p>
            </>
          )}
          {step === 1 && (
            <>
              <h1>What would you like to give?</h1>
              <ul className="fl-pick">
                {baskets.map((x) => {
                  const a = assetForBasket(x.id);
                  return (
                    <li key={x.id}>
                      <button aria-pressed={basket === x.id} onClick={() => setBasket(x.id)} disabled={!x.practice} style={{ ["--fin" as string]: FIN_COLOR[a] }}>
                        <span className="t">{x.plain}</span>
                        <span className="s">{x.practice ? `Live price ${formatFiat(x.price, fiat)} a unit` : "Not in the practice version yet"}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="attr">Live prices. <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a></p>
            </>
          )}
          {step === 2 && (
            <>
              <h1>How much?</h1>
              <div className="field">
                <label htmlFor="amt">Amount in {fiatName(fiat)}</label>
                <div className="money-input">
                  <input id="amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} aria-describedby="amt-hint" />
                  <span className="cur">{fiat.toUpperCase()}</span>
                </div>
                <span id="amt-hint" className="hint">{amountOk ? `That is $${usd.toFixed(2)}. ` : ""}Gifts are {range} during the beta.</span>
              </div>
              <div className="chips">
                {[10, 25, 50, 100].map((u) => <button key={u} className="chip" aria-pressed={Math.abs(usd - u) < 0.5} onClick={() => setAmount(String(Math.round(u * (rate ?? 1))))}>{formatFiat(Math.round(u * (rate ?? 1)), fiat)}</button>)}
              </div>
            </>
          )}
          {step === 3 && (
            <>
              <h1>Who is it for?</h1>
              <div className="field">
                <label htmlFor="nm">Their first name</label>
                <input id="nm" className="input" value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} placeholder="Maya" autoComplete="off" />
                <span className="hint">It goes on the gift tag. It is scrambled so only someone with the link can read it.</span>
              </div>
              <div className="field">
                <label htmlFor="rc">{name.trim() ? `Which country does ${name.trim()} live in?` : "Which country do they live in?"}</label>
                <select id="rc" className="select" value={rc} onChange={(e) => setRc(e.target.value)}>
                  {countries.map((c) => <option key={c.code} value={c.code}>{c.name} ({fiatName(fiatForCountry(c.code))})</option>)}
                </select>
                <span className="hint" role="status">{who === "them" ? "They" : name.trim()} will see the gift in {fiatName(rfiat)}, the money used in {countryName(rc)}.</span>
              </div>
              {quote && !quote.eligibility.ok && <div className="fl-note"><p>{quote.eligibility.reason}</p></div>}
            </>
          )}
          {step === 4 && (
            <>
              <h1>Write the card</h1>
              <div className="field">
                <label htmlFor="msg">Your note</label>
                <textarea id="msg" className="textarea" value={message} maxLength={400} onChange={(e) => setMessage(e.target.value)} placeholder={occ.note(name.trim() || "Maya")} />
                <span className="hint">Scrambled in this browser before it leaves. We cannot read it.</span>
              </div>
              <div className="field">
                <label htmlFor="from">Sign it</label>
                <input id="from" className="input" value={from} maxLength={40} onChange={(e) => setFrom(e.target.value)} placeholder={occ.sign} />
              </div>
              <div className="field">
                <span className="label">Pass colour</span>
                <div className="fl-swatches" role="group" aria-label="Pass colour">
                  {FIN.map((f, i) => <button key={f} className="fl-swatch" aria-pressed={design === i} aria-label={ASSET_META[f].name} onClick={() => setDesign(i)} style={{ background: FIN_BG[f] }} />)}
                </div>
              </div>
              <div className="fl-note">
                <label className="fl-check">
                  <input type="checkbox" checked={usePass} onChange={(e) => setUsePass(e.target.checked)} />
                  <span><strong>Add a secret word</strong> (optional)</span>
                </label>
                <p>{PLAIN.passphrase}</p>
                {usePass && (
                  <div className="field">
                    <label htmlFor="pp">Secret word or phrase</label>
                    <input id="pp" className="input" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="off" aria-invalid={pass.length > 0 && !!passphraseProblem(pass)} />
                    {pass.length > 0 && passphraseProblem(pass) && <span className="fl-why" role="status">{passphraseProblem(pass)}</span>}
                    <button type="button" className="btn btn-quiet btn-sm" onClick={() => setPass(generatePassphrase())}>Suggest one</button>
                    <span className="hint">Without it, the link will not open the gift. Tell {who} the word separately, or write it inside the printed card.</span>
                  </div>
                )}
              </div>
            </>
          )}
          {step === 5 && (
            <>
              <h1>When can {who} open it?</h1>
              <div className="chips" role="group" aria-label="When">
                <button className="chip" aria-pressed={!seal} onClick={() => setSeal(false)}>Right away</button>
                <button className="chip" aria-pressed={seal} onClick={() => setSeal(true)}>On a date I choose</button>
              </div>
              {seal && (
                <div className="field">
                  <label htmlFor="sd">Opens on this date</label>
                  <input id="sd" type="date" className="input" value={sealDate} min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)} max={new Date(Date.now() + 20 * 365 * 86400000).toISOString().slice(0, 10)} onChange={(e) => setSealDate(e.target.value)} />
                  <span className="hint">Until then the gift stays locked. Nobody can open it early, not even you or us. Up to 20 years ahead. Dates count in universal time (UTC).</span>
                </div>
              )}
            </>
          )}
          {step === 6 && (
            <>
              <h1>Wrap it</h1>
              <p className="muted">One tap buys {quote?.eligibility.swapTo ? "gold" : b.short}, locks it in a safe box that belongs only to this gift, and gives you the link. Keepsake pays the network costs.</p>
              <IssuerNote />
              {!progress && (
                <div className="stack" style={{ gap: 12 }}>
                  <button className="btn btn-primary btn-lg" onClick={() => wrap("device")}>Wrap the gift</button>
                  <p className="small fl-faint">{PRACTICE_LINE} A practice wallet is made inside this browser to hold the gift until you send it.</p>
                  {phantom && (
                    <Details title="I have my own Solana wallet">
                      <button className="btn btn-quiet" onClick={() => wrap("phantom")}>Use Phantom (set it to devnet)</button>
                    </Details>
                  )}
                </div>
              )}
              {progress && (
                <div className="fl-card" role="status" aria-live="polite">
                  <ol className="fl-progress">
                    {STEP_ORDER.map((st, i) => {
                      const idx = STEP_ORDER.indexOf(progress);
                      return <li key={st} className={i < idx ? "done" : i === idx ? "now" : ""}>{st === "build" ? `Buying ${b.short} and packing the gift` : STEP_LABELS[st]}</li>;
                    })}
                  </ol>
                </div>
              )}
              {err && <div className="fl-error" role="alert"><p>{err}</p><p className="small">Nothing was sent. Tap Wrap the gift to try again.</p></div>}
            </>
          )}
          {reason && <p className="fl-why" id="why" role="status">{reason}</p>}
          <div className="fl-bar">
            <button className="btn btn-quiet" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || !!progress}>Back</button>
            {step < 6 && <button className="btn btn-primary" onClick={() => setStep((s) => s + 1)} disabled={!canNext} aria-describedby={reason ? "why" : undefined}>Continue</button>}
          </div>
        </div>
      </div>
      {rail}
    </div>
  );
}

function Done({ d, name, wallet }: { d: Wrapped; name: string; wallet: GiftWallet | null }) {
  return (
    <div className="fl-narrow" style={{ maxWidth: 720 }}>
      <h1>Wrapped. It&apos;s ready for {name || "them"}.</h1>
      <p className="lede">Send this link, or print the card. Anyone who has the whole link can open the gift, so send it only to {name || "them"}.</p>
      <SharePanel link={d.link} qr={d.qr} name={name} cardLink={d.cardLink} openTab />
      <div className="fl-note">
        <p><strong>Make sure it arrives whole.</strong> The secret key is the long part after the # sign. If {name || "they"} say it did not open, copy the link again or print the card. {name || "They"} can also ask you to resend it.</p>
      </div>
      <p className="small muted">A copy of this link is saved in this browser under <Link href="/me">My gifts</Link>, where you can also take the gift back until {name || "they"} open it.</p>
      <Details>
        <dl className="fl-kv wide">
          <dt>Proof</dt><dd><a href={d.proof} target="_blank" rel="noreferrer">Wrap transaction on Solana (practice network)</a></dd>
          <dt>The safe box</dt><dd><a href={d.vault} target="_blank" rel="noreferrer">{d.gift}</a></dd>
          {d.receiptHash && <><dt>Why this token</dt><dd><Link href={`/r/${d.receiptHash}`}>Receipt</Link></dd></>}
          {wallet && <><dt>Sent from</dt><dd>{short(wallet.publicKey)} ({wallet.label})</dd></>}
        </dl>
      </Details>
      <div className="row"><Link className="btn btn-quiet" href="/send">Send another</Link><Link className="btn btn-quiet" href="/me">My gifts</Link></div>
    </div>
  );
}
