"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { claimKeypair, newSeed, protectSeed, seedToFragment } from "@/lib/crypto/claim-key";
import { sealNote } from "@/lib/crypto/seal";
import { deviceWallet, hasPhantom, phantomWallet, short, type GiftWallet } from "@/lib/wallet";
import { post, saveGift, signServerTx } from "@/lib/client";
import { COUNTRIES, countryName, fiatForCountry, fiatName, formatFiat } from "@/lib/fiat";
import { formatTokenAmount } from "@/lib/amount";
import type { AssetFamily } from "@/lib/catalogue";
import { familyFace } from "@/components/GiftBox";

type B = { id: string; plain: string; short: string; family: AssetFamily; price: number | null; practice: boolean };
type Quote = {
  basket: string; requested: string; eligibility: { ok: boolean; reason?: string; swapTo?: string }; chosen: string | null; line: string | null; receiptHash: string | null;
  tokenAmount: number | null; fees: { feeUsd: number; postageUsd: number; totalUsd: number }; recipientFiat: { code: string; rate: number | null; amount: number | null };
  practice: { available: boolean; symbol?: string };
};

const OCCASIONS = [
  ["birthday", "Birthday"], ["wedding", "Wedding"], ["baby", "New baby"], ["graduation", "Graduation"], ["thank-you", "Thank you"], ["anniversary", "Work anniversary"], ["just-because", "Just because"],
] as const;
const STEPS = ["Occasion", "What", "How much", "Who", "Card", "When", "Wrap"];
const DESIGNS = [
  { name: "Velvet and rose", bg: "#4a1c4c", fg: "#b8325c" },
  { name: "Tissue and foil", bg: "#e3dcef", fg: "#8e6e1f" },
  { name: "Banknote sage", bg: "#2f6b4f", fg: "#e3dcef" },
];

export default function SendFlow({ baskets, fiat, country, rate, initialBasket }: { baskets: B[]; fiat: string; country: string; rate: number | null; initialBasket: string; fetchedAt: number }) {
  const [step, setStep] = useState(0);
  const [occasion, setOccasion] = useState("birthday");
  const [basket, setBasket] = useState(initialBasket);
  const [amount, setAmount] = useState(() => String(rate ? Math.round(25 * rate) : 25));
  const [name, setName] = useState("");
  const [rc, setRc] = useState(country === "IN" ? "PH" : country);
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
  const [progress, setProgress] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ gift: string; link: string; sig: string; proof: string; vault: string; receiptHash: string | null; qr: string; cardLink: string } | null>(null);

  useEffect(() => setPhantom(hasPhantom()), []);

  const usd = rate ? Number(amount) / rate : Number(amount);
  const amountOk = Number.isFinite(usd) && usd >= 5 && usd <= 100;
  const b = baskets.find((x) => x.id === basket)!;
  const rfiat = fiatForCountry(rc);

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
  const canNext = [true, true, amountOk && !!quote, name.trim().length > 0 && (quote?.eligibility.ok || !!quote?.eligibility.swapTo), !usePass || pass.trim().length >= 4, !seal || unlockTs > Date.now() / 1000, true][step];
  const why = [null, null, amountOk ? (quote ? null : qErr ?? "Getting a live price…") : `Gifts are ${formatFiat(5 * (rate ?? 1), fiat)} to ${formatFiat(100 * (rate ?? 1), fiat)} during the beta.`,
    name.trim() ? (quote && !quote.eligibility.ok && !quote.eligibility.swapTo ? quote.eligibility.reason : null) : "Add their first name so the tag can say who it's for.",
    usePass && pass.trim().length < 4 ? "A passphrase needs at least 4 characters." : null, seal && !(unlockTs > Date.now() / 1000) ? "Pick a date after today." : null, null][step];

  const wrap = async (kind: "device" | "phantom") => {
    setErr(null);
    try {
      setProgress("Getting your wallet ready…");
      const w = kind === "phantom" ? await phantomWallet() : deviceWallet(true)!;
      setWallet(w);
      setProgress("Making the gift's key in this browser…");
      const s = newSeed();
      const derived = usePass ? await protectSeed(s, pass) : s;
      const claim = claimKeypair(derived).publicKey.toBase58();
      const note = await sealNote(derived, { to: name.trim(), from: from.trim() || undefined, message: message.trim() || undefined, occasion });
      setProgress(`Buying ${b.short} and building the gift…`);
      const built = await post<{ gift: string; tx: string; receiptHash: string | null }>("/api/send/build", {
        basket, usd: Number(usd.toFixed(2)), country: rc, sender: w.publicKey.toBase58(), claim, unlockTs, protected: usePass, kind: "single",
      });
      setProgress(w.kind === "phantom" ? "Waiting for your signature in Phantom…" : "Signing with your practice wallet…");
      const signed = await signServerTx(built.tx, w);
      setProgress("Sealing the vault on Solana…");
      const sent = await post<{ signature: string; proof: string; vault: string }>("/api/send/submit", {
        gift: built.gift, tx: signed, occasion, design, note, recipientCountry: rc, protected: usePass,
      });
      const link = `${location.origin}/g/${built.gift}#${seedToFragment(s)}`;
      const cardLink = `/card/${built.gift}#${seedToFragment(s)}`;
      const qr = await QRCode.toDataURL(link, { margin: 1, width: 360, color: { dark: "#24203f", light: "#ffffff" } });
      saveGift({ gift: built.gift, link, to: name.trim(), basket, usd, at: Date.now(), kind: "single", role: "sent" });
      setDone({ gift: built.gift, link, sig: sent.signature, proof: sent.proof, vault: sent.vault, receiptHash: built.receiptHash, qr, cardLink });
      setProgress(null);
    } catch (e) {
      setProgress(null);
      setErr((e as Error).message);
    }
  };

  if (done) return <Done d={done} name={name} wallet={wallet} />;

  const rail = (
    <aside className="send-rail">
      <div className="envelope">
        <div className="inner stack" style={{ gap: 10 }}>
          <span className="faint small">{OCCASIONS.find((o) => o[0] === occasion)?.[1]} gift{name ? ` for ${name}` : ""}</span>
          <p className="big-amount" style={{ fontSize: 36 }}>{amountOk ? formatFiat(Number(amount), fiat) : "—"}</p>
          <p className="muted">of {quote?.eligibility.swapTo ? "gold" : b.short}{quote?.chosen ? ` (${quote.chosen})` : ""}</p>
          {quote?.tokenAmount != null && <p className="small muted tabular">About {formatTokenAmount(quote.tokenAmount)} {quote.chosen} at today&apos;s live price</p>}
          {quote && (
            <dl className="kv small" style={{ gridTemplateColumns: "1fr auto" }}>
              <dt>Fee (1%, at least $0.25)</dt><dd className="tabular">{formatFiat(quote.fees.feeUsd * (rate ?? 1), fiat)}</dd>
              <dt>Postage</dt><dd className="tabular">{formatFiat(0.25 * (rate ?? 1), fiat)}</dd>
              <dt>You pay</dt><dd className="tabular"><strong>{formatFiat(quote.fees.totalUsd * (rate ?? 1), fiat)}</strong></dd>
              <dt>{name || "They"} will see</dt><dd className="tabular">≈ {formatFiat(quote.recipientFiat.amount, rfiat)}</dd>
            </dl>
          )}
          <p className="small faint">Practice mode: nothing is charged. The fee and postage show what mainnet will cost.</p>
          {seal && unlockTs > 0 && <p className="seal small">Sealed until {new Date(unlockTs * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })} (UTC)</p>}
        </div>
      </div>
      {quote?.line && (
        <div className="slip" style={{ marginTop: 16 }}>
          <p className="small"><strong>Why this token.</strong> {quote.line}</p>
          <p className="attr" style={{ marginTop: 6 }}><a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a>. <a href="https://www.geckoterminal.com" target="_blank" rel="noreferrer">On-chain data provided by GeckoTerminal</a></p>
        </div>
      )}
    </aside>
  );

  return (
    <div className="send-grid">
      <div className="min0">
        <ol className="stepper" aria-label="Steps">
          {STEPS.map((s, i) => <li key={s} aria-current={i === step ? "step" : undefined}>{s}</li>)}
        </ol>
        <div className="stack" style={{ gap: 20 }}>
          {step === 0 && (
            <>
              <h1>What&apos;s the occasion?</h1>
              <div className="chips" role="group" aria-label="Occasion">
                {OCCASIONS.map(([id, label]) => <button key={id} className="chip" aria-pressed={occasion === id} onClick={() => setOccasion(id)}>{label}</button>)}
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <h1>What would you like to give?</h1>
              <ul className="basket-pick">
                {baskets.map((x) => (
                  <li key={x.id}>
                    <button aria-pressed={basket === x.id} onClick={() => setBasket(x.id)} disabled={!x.practice}>
                      <span className="p" style={{ borderLeft: `4px solid ${familyFace(x.family)}`, paddingLeft: 8 }}>{x.plain}</span>
                      <span className="small muted tabular">{x.practice ? `${formatFiat(x.price, fiat)} per token` : "Not in practice mode yet"}</span>
                    </button>
                  </li>
                ))}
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
                <span id="amt-hint" className="hint">{amountOk ? `That's $${usd.toFixed(2)}. ` : ""}Gifts are {formatFiat(Math.ceil(5 * (rate ?? 1)), fiat)} to {formatFiat(Math.floor(100 * (rate ?? 1)), fiat)} during the beta.</span>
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
                <span className="hint">It goes on the tag, encrypted. Only someone with the link can read it.</span>
              </div>
              <div className="field">
                <label htmlFor="rc">Where does {name || "they"} live?</label>
                <select id="rc" className="select" value={rc} onChange={(e) => setRc(e.target.value)}>
                  {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                </select>
                <span className="hint">They&apos;ll see the gift in {fiatName(rfiat)}.</span>
              </div>
              {quote && !quote.eligibility.ok && <div className="slip"><p>{quote.eligibility.reason}</p></div>}
            </>
          )}
          {step === 4 && (
            <>
              <h1>Write the card</h1>
              <div className="field">
                <label htmlFor="msg">Your note</label>
                <textarea id="msg" className="textarea hand" style={{ fontSize: 22 }} value={message} maxLength={400} onChange={(e) => setMessage(e.target.value)} placeholder={`Happy birthday, ${name || "Maya"}! Your first slice of something real.`} />
                <span className="hint">Encrypted in this browser before it leaves. We can&apos;t read it.</span>
              </div>
              <div className="field">
                <label htmlFor="from">Sign it</label>
                <input id="from" className="input" value={from} maxLength={40} onChange={(e) => setFrom(e.target.value)} placeholder="Love, Aunt Rita" />
              </div>
              <div className="field">
                <span className="label">Card design</span>
                <div className="designs" role="group" aria-label="Card design">
                  {DESIGNS.map((d, i) => (
                    <button key={d.name} className="design-swatch" aria-pressed={design === i} aria-label={d.name} onClick={() => setDesign(i)} style={{ background: `linear-gradient(135deg, ${d.bg} 60%, ${d.fg} 60%)` }} />
                  ))}
                </div>
              </div>
              <label className="row" style={{ minHeight: 44 }}>
                <input type="checkbox" checked={usePass} onChange={(e) => setUsePass(e.target.checked)} style={{ width: 22, height: 22 }} />
                <span>Add a passphrase (for printed cards)</span>
              </label>
              {usePass && (
                <div className="field">
                  <label htmlFor="pp">Passphrase</label>
                  <input id="pp" className="input" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="off" />
                  <span className="hint">Say it or write it inside the card. The link alone won&apos;t open the gift without it.</span>
                </div>
              )}
            </>
          )}
          {step === 5 && (
            <>
              <h1>When can they open it?</h1>
              <div className="chips" role="group" aria-label="When">
                <button className="chip" aria-pressed={!seal} onClick={() => setSeal(false)}>Right away</button>
                <button className="chip" aria-pressed={seal} onClick={() => setSeal(true)}>Seal until a date</button>
              </div>
              {seal && (
                <div className="field">
                  <label htmlFor="sd">Opens on (UTC)</label>
                  <input id="sd" type="date" className="input" value={sealDate} min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)} max={new Date(Date.now() + 20 * 365 * 86400000).toISOString().slice(0, 10)} onChange={(e) => setSealDate(e.target.value)} />
                  <span className="hint">The gift program on Solana won&apos;t open the vault before this date, for anyone. Up to 20 years.</span>
                </div>
              )}
            </>
          )}
          {step === 6 && (
            <>
              <h1>Wrap it</h1>
              <p className="muted">One signature buys {quote?.eligibility.swapTo ? "gold" : b.short}, locks it in a vault on Solana and wraps the gift. Keepsake pays the network fees.</p>
              {!progress && (
                <div className="stack" style={{ gap: 10 }}>
                  <button className="btn btn-primary btn-lg" onClick={() => wrap("device")}>Wrap and send with a practice wallet</button>
                  {phantom ? (
                    <button className="btn btn-quiet btn-lg" onClick={() => wrap("phantom")}>Use Phantom (set it to devnet)</button>
                  ) : (
                    <p className="small faint">Have Phantom? Open this page in a browser with Phantom installed to sign with it.</p>
                  )}
                  <p className="small faint">The practice wallet lives in this browser. On devnet, a practice token stands in for the Jupiter swap, priced off the live {quote?.chosen ?? "token"} price.</p>
                </div>
              )}
              {progress && (
                <div className="progress slip" role="status" aria-live="polite">
                  <ol>
                    {["Getting your wallet ready…", "Making the gift's key in this browser…", "Buying", "Sign", "Sealing the vault on Solana…"].map((p, i, arr) => {
                      const idx = arr.findIndex((x) => progress.startsWith(x.slice(0, 6)) || progress.startsWith(x));
                      const cls = i < idx ? "done" : i === idx ? "now" : "";
                      const label = i === 2 ? `Buying ${b.short} and building the gift` : i === 3 ? "Signing" : p.replace("…", "");
                      return <li key={i} className={cls}>{label}</li>;
                    })}
                  </ol>
                </div>
              )}
              {err && <div className="error-box" role="alert"><p>{err}</p></div>}
            </>
          )}
          {why && <p className="small" style={{ color: "var(--warn)" }} role="status">{why}</p>}
          <div className="step-bar">
            <button className="btn btn-quiet" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || !!progress}>Back</button>
            {step < 6 && <button className="btn btn-primary" onClick={() => setStep((s) => s + 1)} disabled={!canNext}>Continue</button>}
          </div>
        </div>
      </div>
      {rail}
    </div>
  );
}

function Done({ d, name, wallet }: { d: { gift: string; link: string; sig: string; proof: string; vault: string; receiptHash: string | null; qr: string; cardLink: string }; name: string; wallet: GiftWallet | null }) {
  const [copied, setCopied] = useState(false);
  const text = encodeURIComponent(`A gift for you${name ? `, ${name}` : ""}: `);
  const url = encodeURIComponent(d.link);
  return (
    <div className="col stack" style={{ gap: 22, maxWidth: 760 }}>
      <h1>Wrapped. It&apos;s ready for {name || "them"}.</h1>
      <p className="lede">Send this link, or print the card. Anyone with the whole link can open the gift, so send it only to {name || "them"}.</p>
      <div className="done-links">
        <div className="link-box">
          <code>{d.link}</code>
          <button className="btn btn-primary btn-sm" onClick={() => { navigator.clipboard?.writeText(d.link).then(() => setCopied(true)).catch(() => {}); }}>{copied ? "Copied" : "Copy link"}</button>
        </div>
        <div className="row">
          <a className="btn btn-quiet btn-sm" href={`https://wa.me/?text=${text}${url}`} target="_blank" rel="noreferrer">WhatsApp</a>
          <a className="btn btn-quiet btn-sm" href={`https://t.me/share/url?url=${url}&text=${text}`} target="_blank" rel="noreferrer">Telegram</a>
          <a className="btn btn-quiet btn-sm" href={`mailto:?subject=${encodeURIComponent("A gift for you")}&body=${text}${url}`}>Email</a>
          <Link className="btn btn-quiet btn-sm" href={d.cardLink}>Print the card</Link>
        </div>
      </div>
      <div className="row" style={{ alignItems: "flex-start", gap: 24 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="qr" src={d.qr} alt="QR code for the gift link" />
        <dl className="kv min0" style={{ flex: 1 }}>
          <dt>Proof</dt><dd><a href={d.proof} target="_blank" rel="noreferrer">Wrap transaction on Solana devnet</a></dd>
          <dt>The vault</dt><dd><a href={d.vault} target="_blank" rel="noreferrer">{d.gift}</a></dd>
          {d.receiptHash && <><dt>Why this token</dt><dd><Link href={`/r/${d.receiptHash}`}>Receipt</Link> <span className="faint small">(its hash is stored in the gift on chain)</span></dd></>}
          {wallet && <><dt>Sent from</dt><dd>{short(wallet.publicKey)} <span className="faint small">({wallet.label})</span></dd></>}
        </dl>
      </div>
      <p className="small muted">A copy of this link is saved in this browser under <Link href="/me">My gifts</Link>, where you can also cancel the gift until {name || "they"} accepts it.</p>
      <div className="row"><Link className="btn btn-quiet" href="/send">Send another</Link><Link className="btn btn-quiet" href="/me">My gifts</Link></div>
    </div>
  );
}
