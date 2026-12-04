"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { claimKeypair, newSeed, seedToFragment } from "@/lib/crypto/claim-key";
import { sealNote } from "@/lib/crypto/seal";
import { post } from "@/lib/client";
import { fiatName, formatFiat } from "@/lib/fiat";
import Pass, { assetForBasket } from "@/components/Pass";
import SharePanel from "@/components/flows/SharePanel";
import Details from "@/components/flows/Details";
import CapabilityBanner from "@/components/flows/CapabilityBanner";
import "@/components/flows/flows.css";

type B = { id: string; plain: string; short: string };
type Made = { link: string; qr: string; ms: number; proof: string; vault: string; chosen: string | null; swappedTo: string | null };

export default function TryFlow({ baskets, fiat, country, rate, lines }: { baskets: B[]; fiat: string; country: string; rate: number | null; lines?: Record<string, { values: number[]; times: number[] }> }) {
  const [basket, setBasket] = useState(baskets[0]?.id ?? "sp500");
  const [usd, setUsd] = useState(10);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [opened, setOpened] = useState(false);
  const [secs, setSecs] = useState(0);
  const t0 = useRef(0);

  useEffect(() => {
    if (!busy && !made) return;
    if (made) return;
    const t = setInterval(() => setSecs(Math.round((Date.now() - t0.current) / 100) / 10), 100);
    return () => clearInterval(t);
  }, [busy, made]);

  const make = async () => {
    setErr(null);
    setBusy(true);
    t0.current = Date.now();
    try {
      const s = newSeed();
      const claim = claimKeypair(s).publicKey.toBase58();
      const to = name.trim() || "you";
      const note = await sealNote(s, { to, from: "Keepsake", message: "This is a practice gift. Nothing about it is real money, but the prices and the way it works are real.", occasion: "just-because" });
      const r = await post<{ gift: string; proof: string; vault: string; chosen: string | null; swappedTo: string | null }>("/api/practice/gift", { basket, usd, claim, country, occasion: "just-because", design: 0, note });
      const link = `${location.origin}/g/${r.gift}#${seedToFragment(s)}`;
      const qr = await QRCode.toDataURL(link, { margin: 1, width: 360, color: { dark: "#0f1222", light: "#ffffff" } });
      setMade({ link, qr, ms: Date.now() - t0.current, proof: r.proof, vault: r.vault, chosen: r.chosen, swappedTo: r.swappedTo });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const amounts = [5, 10, 25];
  const step = !made ? 1 : opened ? 3 : 2;

  const ln = lines?.[basket];
  const bk = baskets.find((b) => b.id === basket);
  const local = Math.round(usd * (rate ?? 1));
  const preview = ln && ln.values.length > 4 ? (
    <aside className="pg-visual" aria-label="Preview of the gift you are making">
      <Pass key={basket} asset={assetForBasket(basket)} name={bk ? bk.short.replace(/^the /i, "").replace(/^./, (c) => c.toUpperCase()) : undefined} pill="Preview" values={ln.values} times={ln.times} fiat={fiat} given={local} amountText={formatFiat(local, fiat, { whole: true })} chip="Practice" forLine={`For ${name.trim() || "Maya"}, from you`} scrub={false} />
      <span className="cap">Your friend opens a card like this: the real price line for the last year, in their own currency. It changes as you choose.</span>
    </aside>
  ) : null;
  return (
    <>
    <div className="fl-narrow" style={{ maxWidth: "none" }}>
      <div className="fl-head">
        <h1>Try it without a wallet</h1>
        <p className="lede">Make a practice gift, get its link and open it in a second tab. About 30 seconds, nothing to install, nothing charged.</p>
      </div>
      <CapabilityBanner />
      <ol className="fl-try-steps" aria-label="What happens">
        <li data-s={step > 1 ? "done" : "now"}><span><strong>Make a practice gift.</strong> One tap. Keepsake wraps it for you.</span></li>
        <li data-s={step > 2 ? "done" : step === 2 ? "now" : ""}><span><strong>Get its link.</strong> This is what you would send to a friend or print on a card.</span></li>
        <li data-s={step === 3 ? "now" : ""}><span><strong>Open it in a second tab.</strong> See what your friend sees: the gift in their own money.</span></li>
      </ol>

      {!made && (
        <div className="fl-card">
          <div className="field">
            <span className="label">What would you like to give?</span>
            <div className="chips" role="group" aria-label="What to give">
              {baskets.map((b) => <button key={b.id} className="chip" aria-pressed={basket === b.id} onClick={() => setBasket(b.id)}>{b.plain}</button>)}
            </div>
          </div>
          <div className="field">
            <span className="label">How much, in {fiatName(fiat)}?</span>
            <div className="chips" role="group" aria-label="Amount">
              {amounts.map((a) => <button key={a} className="chip" aria-pressed={usd === a} onClick={() => setUsd(a)}>{formatFiat(Math.round(a * (rate ?? 1)), fiat, { whole: true })}</button>)}
            </div>
          </div>
          <div className="field">
            <label htmlFor="try-name">Their first name (optional)</label>
            <input id="try-name" className="input" value={name} onChange={(e) => setName(e.target.value.slice(0, 30))} placeholder="Maya" autoComplete="off" />
          </div>
          <button className="btn btn-primary btn-lg" onClick={make} disabled={busy}>{busy ? `Wrapping… ${secs.toFixed(1)} s` : "Make a practice gift"}</button>
          {err && <div className="fl-error" role="alert"><p>{err}</p></div>}
          <p className="small fl-faint">Practice version: the gift is made on Solana&apos;s test network with a practice token priced off the real one. Nothing is charged and no real money moves. Practice gifts are limited to a few per hour.</p>
        </div>
      )}

      {made && (
        <div className="stack" style={{ gap: 16 }} aria-live="polite">
          <div className="fl-note"><p><strong>Done in {(made.ms / 1000).toFixed(1)} seconds.</strong> Your practice gift is wrapped.{made.swappedTo ? ` It became gold, because stocks are not offered in your country.` : ""}</p></div>
          <SharePanel link={made.link} qr={made.qr} name={name.trim()} openTab />
          <button className="btn btn-primary btn-lg" onClick={() => { setOpened(true); window.open(made.link, "_blank", "noopener"); }}>Open it in a second tab</button>
          <p className="small fl-faint">For the full picture, paste the link into a private window, or scan the QR code with your phone. That is exactly what your friend would see. The key to the gift is the part after the # sign, so keep the whole link.</p>
          <Details>
            <dl className="fl-kv wide">
              <dt>Proof</dt><dd><a href={made.proof} target="_blank" rel="noreferrer">Transaction on Solana (practice network)</a></dd>
              <dt>The safe box</dt><dd><a href={made.vault} target="_blank" rel="noreferrer">{made.vault.split("/address/")[1]?.split("?")[0]}</a></dd>
              {made.chosen && <><dt>Token used</dt><dd>{made.chosen}</dd></>}
            </dl>
          </Details>
          <div className="row"><button className="btn btn-quiet" onClick={() => { setMade(null); setOpened(false); }}>Make another</button><Link className="btn btn-quiet" href="/send">Send a real one</Link></div>
        </div>
      )}
    </div>
    {preview}
    </>
  );
}
