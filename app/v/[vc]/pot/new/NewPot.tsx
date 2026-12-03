"use client";
import Link from "next/link";
import { useState } from "react";
import QRCode from "qrcode";
import { claimKeypair, newSeed, seedToFragment } from "@/lib/crypto/claim-key";
import { sealNote } from "@/lib/crypto/seal";
import { claimLinkFile, deviceWallet, downloadTextFile, hasPhantom, phantomWallet } from "@/lib/wallet";
import { post, saveGift, signServerTx } from "@/lib/client";
import { dialToUrl, potActionUrl, solanaPayUrl } from "@/lib/actions";
import Details from "@/components/flows/Details";
import IssuerNote from "@/components/flows/IssuerNote";
import { PRACTICE_LINE } from "@/components/flows/copy";
import "@/components/flows/flows.css";

const BOXES = [["gold", "Gold", "Works for guests everywhere, including where tokenized stocks are not offered."], ["sp500", "A slice of America (S&P 500)", "The 500 biggest US companies in one."], ["dollars", "Dollars", "Steady, no ups and downs."], ["bitcoin", "Some Bitcoin", "Big ups and downs."]] as const;
const OCC = [["wedding", "Wedding"], ["baby", "New baby"], ["birthday", "Birthday"], ["graduation", "Graduation"]] as const;

export default function NewPot({ country }: { country: string }) {
  const [names, setNames] = useState("");
  const [occasion, setOccasion] = useState("wedding");
  const [date, setDate] = useState("");
  const [seal, setSeal] = useState(false);
  const [basket, setBasket] = useState("gold");
  const [goal, setGoal] = useState("");
  const [listed, setListed] = useState(false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [done, setDone] = useState<{ slug: string; claim: string; potLink: string; qr: string; payQr: string; blink: string; proof: string } | null>(null);

  const unlockTs = seal && date ? Math.floor(Date.parse(date + "T00:00:00Z") / 1000) : 0;
  const ready = names.trim().length >= 2 && (!seal || unlockTs > Date.now() / 1000);
  const why = names.trim().length < 2 ? "Type whose pot this is, for example Priya & Arjun." : seal && !(unlockTs > Date.now() / 1000) ? "Pick a day after today, or untick the lock." : null;

  const create = async (kind: "device" | "phantom") => {
    setErr(null);
    try {
      setBusy("Getting ready…");
      const w = kind === "phantom" ? await phantomWallet() : deviceWallet(true)!;
      const s = newSeed();
      const claim = claimKeypair(s).publicKey.toBase58();
      const note = await sealNote(s, { to: names.trim(), from: "Your guests", message: "Everyone who chipped in to your pot.", occasion });
      setBusy("Building the pot…");
      const built = await post<{ gift: string; tx: string }>("/api/send/build", { basket, usd: 0, country, sender: w.publicKey.toBase58(), claim, unlockTs, kind: "pot" });
      setBusy(w.kind === "phantom" ? "Waiting for your signature in Phantom…" : "Signing…");
      const signed = await signServerTx(built.tx, w);
      setBusy("Opening the pot…");
      const r = await post<{ signature: string; proof: string; potSlug: string }>("/api/send/submit", {
        gift: built.gift, tx: signed, occasion, note, recipientCountry: country,
        pot: { names: names.trim(), occasion, dateIso: date, goalUsd: Number(goal) || null, listed },
      });
      const claimLink = `${location.origin}/g/${built.gift}#${seedToFragment(s)}`;
      const potLink = `${location.origin}/pot/${r.potSlug}`;
      const action = potActionUrl(location.origin, r.potSlug);
      saveGift({ gift: built.gift, link: claimLink, to: names.trim(), basket, usd: 0, at: Date.now(), kind: "pot", potSlug: r.potSlug, role: "sent" });
      setDone({
        slug: r.potSlug, claim: claimLink, potLink, proof: r.proof, blink: dialToUrl(action),
        qr: await QRCode.toDataURL(potLink, { margin: 1, width: 320, color: { dark: "#0f1222", light: "#ffffff" } }),
        payQr: await QRCode.toDataURL(solanaPayUrl(action), { margin: 1, width: 320, color: { dark: "#0f1222", light: "#ffffff" } }),
      });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (done) {
    return (
      <div className="stack" style={{ gap: 20 }}>
        <h2>Your pot is open</h2>
        <div className="fl-card">
          <h3>1. For guests: the invitation link and QR</h3>
          <p className="muted">Put this on the invitation or in the group chat. Any phone camera opens it, and guests can chip in without installing anything.</p>
          <div className="fl-qr-wrap">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="fl-qr" src={done.qr} alt="QR code for the pot page" />
            <div className="stack" style={{ gap: 10 }}>
              <Link className="btn btn-primary" href={`/pot/${done.slug}`}>Open the pot page</Link>
              <button className="btn btn-quiet" onClick={() => navigator.clipboard?.writeText(done.potLink).then(() => setCopied(true)).catch(() => {})}>{copied ? "Copied" : "Copy the pot link"}</button>
            </div>
          </div>
          <Details title="For guests who already use a Solana wallet">
            <p className="small muted">These let a guest chip in from their own wallet app, with no page to visit.</p>
            <div className="fl-qr-wrap">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="fl-qr" src={done.payQr} alt="Solana Pay QR code for chip-ins" />
              <div className="stack" style={{ gap: 8 }}>
                <a className="btn btn-quiet" href={done.blink} target="_blank" rel="noreferrer">Open the chip-in as a Blink</a>
                <p className="small fl-faint">A Blink is a chip-in button that works inside X and other apps that support Solana Actions.</p>
              </div>
            </div>
          </Details>
        </div>
        <div className="fl-card">
          <h3>2. For the couple only: the private claim link</h3>
          <p className="muted">This link opens the pot, so give it only to the couple, ideally on the day. Anyone who holds it can open the pot. It is saved in this browser under <Link href="/me">My gifts</Link>, and you can also keep a copy as a file.</p>
          <div className="fl-linkbox"><code>{done.claim}</code><button className="btn btn-primary btn-sm" onClick={() => navigator.clipboard?.writeText(done.claim)}>Copy</button></div>
          <button className="btn btn-quiet" onClick={() => downloadTextFile(claimLinkFile({ link: done.claim, what: "a group pot", to: names.trim() }))}>Save the claim link as a file</button>
        </div>
        <IssuerNote />
        <Details><p className="small"><a href={done.proof} target="_blank" rel="noreferrer">See the transaction that opened the pot</a></p></Details>
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="field">
        <label htmlFor="names">Whose pot is it?</label>
        <input id="names" className="input" value={names} maxLength={60} onChange={(e) => setNames(e.target.value)} onBlur={() => names && setTouched(true)} placeholder="Priya & Arjun" />
      </div>
      <div className="field">
        <span className="label">Occasion</span>
        <div className="chips" role="group" aria-label="Occasion">{OCC.map(([id, l]) => <button key={id} className="chip" aria-pressed={occasion === id} onClick={() => setOccasion(id)}>{l}</button>)}</div>
      </div>
      <div className="field">
        <label htmlFor="pd">The day</label>
        <input id="pd" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} min={new Date().toISOString().slice(0, 10)} />
        <label className="fl-check">
          <input type="checkbox" checked={seal} onChange={(e) => setSeal(e.target.checked)} />
          <span>Lock the pot until this day</span>
        </label>
        <span className="hint">A locked pot cannot be opened early, by anyone. Dates count in universal time (UTC).</span>
      </div>
      <div className="field">
        <span className="label">What goes in the pot</span>
        <ul className="fl-pick">
          {BOXES.map(([id, l, d]) => (
            <li key={id}><button aria-pressed={basket === id} onClick={() => setBasket(id)} style={{ ["--fin" as string]: id === "gold" ? "#e7c56f" : id === "sp500" ? "#2a47c9" : id === "bitcoin" ? "#ff9a2b" : "#1fa3b5" }}><span className="t">{l}</span><span className="s">{d}</span></button></li>
          ))}
        </ul>
      </div>
      <div className="field">
        <label htmlFor="goal">Goal in dollars (optional)</label>
        <input id="goal" className="input" inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="500" />
        <span className="hint">Pots hold up to $1,000 during the beta.</span>
      </div>
      <label className="fl-check">
        <input type="checkbox" checked={listed} onChange={(e) => setListed(e.target.checked)} />
        <span>List this pot on the Keepsake home page. Anyone could then see the names and every guest&apos;s note. Off keeps it to people with the link.</span>
      </label>
      <IssuerNote />
      {err && <div className="fl-error" role="alert"><p>{err}</p></div>}
      {why && touched && !busy && <p className="fl-why" role="status">{why}</p>}
      <div className="stack" style={{ gap: 10 }}>
        <button className="btn btn-primary btn-lg" aria-disabled={!ready || !!busy} onClick={() => { if (!ready) { setTouched(true); return; } if (!busy) create("device"); }}>{busy ?? "Open the pot"}</button>
        <p className="small fl-faint">{PRACTICE_LINE} A practice wallet is made in this browser to run the pot.</p>
        {hasPhantom() && !busy && <Details title="I have my own Solana wallet"><button className="btn btn-quiet" aria-disabled={!ready} onClick={() => { if (!ready) { setTouched(true); return; } create("phantom"); }}>Use Phantom (set to the test network)</button></Details>}
      </div>
    </div>
  );
}
