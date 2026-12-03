"use client";
import Link from "next/link";
import { useState } from "react";
import QRCode from "qrcode";
import { claimKeypair, newSeed, seedToFragment } from "@/lib/crypto/claim-key";
import { sealNote } from "@/lib/crypto/seal";
import { deviceWallet, hasPhantom, phantomWallet } from "@/lib/wallet";
import { post, saveGift, signServerTx } from "@/lib/client";

const BOXES = [["gold", "Gold"], ["sp500", "A slice of America (S&P 500)"], ["dollars", "Dollars"], ["bitcoin", "Some Bitcoin"]] as const;

export default function NewPot({ country }: { country: string }) {
  const [names, setNames] = useState("");
  const [occasion, setOccasion] = useState("wedding");
  const [date, setDate] = useState("");
  const [seal, setSeal] = useState(false);
  const [basket, setBasket] = useState("gold");
  const [goal, setGoal] = useState("");
  const [listed, setListed] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ slug: string; claim: string; qr: string; proof: string } | null>(null);

  const unlockTs = seal && date ? Math.floor(Date.parse(date + "T00:00:00Z") / 1000) : 0;
  const ready = names.trim().length >= 2 && (!seal || unlockTs > Date.now() / 1000);

  const create = async (kind: "device" | "phantom") => {
    setErr(null);
    try {
      setBusy("Getting your wallet ready…");
      const w = kind === "phantom" ? await phantomWallet() : deviceWallet(true)!;
      const s = newSeed();
      const claim = claimKeypair(s).publicKey.toBase58();
      const note = await sealNote(s, { to: names.trim(), from: "Your guests", message: "Everyone who chipped in to your pot.", occasion });
      setBusy("Building the pot…");
      const built = await post<{ gift: string; tx: string }>("/api/send/build", { basket, usd: 0, country, sender: w.publicKey.toBase58(), claim, unlockTs, kind: "pot" });
      setBusy(w.kind === "phantom" ? "Waiting for your signature in Phantom…" : "Signing with your practice wallet…");
      const signed = await signServerTx(built.tx, w);
      setBusy("Opening the vault on Solana…");
      const r = await post<{ signature: string; proof: string; potSlug: string }>("/api/send/submit", {
        gift: built.gift, tx: signed, occasion, note, recipientCountry: country,
        pot: { names: names.trim(), occasion, dateIso: date, goalUsd: Number(goal) || null, listed },
      });
      const claimLink = `${location.origin}/g/${built.gift}#${seedToFragment(s)}`;
      const potLink = `${location.origin}/pot/${r.potSlug}`;
      saveGift({ gift: built.gift, link: claimLink, to: names.trim(), basket, usd: 0, at: Date.now(), kind: "pot", potSlug: r.potSlug, role: "sent" });
      setDone({ slug: r.potSlug, claim: claimLink, qr: await QRCode.toDataURL(potLink, { margin: 1, width: 320 }), proof: r.proof });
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
        <div className="slip stack">
          <h3>For guests: the pot page</h3>
          <p className="muted">Put this link or the QR on the invitation.</p>
          <div className="row" style={{ alignItems: "flex-start" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="qr" src={done.qr} alt="QR code for the pot page" />
            <Link className="btn btn-primary" href={`/pot/${done.slug}`}>Open the pot page</Link>
          </div>
        </div>
        <div className="slip stack">
          <h3>For the couple only: the claim link</h3>
          <p className="muted">This link opens the pot. Anyone holding it can open it, so give it only to the couple. It&apos;s saved in this browser under My gifts.</p>
          <div className="link-box"><code>{done.claim}</code><button className="btn btn-primary btn-sm" onClick={() => navigator.clipboard?.writeText(done.claim)}>Copy</button></div>
        </div>
        <p className="small"><a href={done.proof} target="_blank" rel="noreferrer">See the transaction that opened the vault</a></p>
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="field">
        <label htmlFor="names">Whose pot is it?</label>
        <input id="names" className="input" value={names} maxLength={60} onChange={(e) => setNames(e.target.value)} placeholder="Priya & Arjun" />
      </div>
      <div className="field">
        <span className="label">Occasion</span>
        <div className="chips">{[["wedding", "Wedding"], ["baby", "New baby"], ["birthday", "Birthday"], ["graduation", "Graduation"]].map(([id, l]) => <button key={id} className="chip" aria-pressed={occasion === id} onClick={() => setOccasion(id)}>{l}</button>)}</div>
      </div>
      <div className="field">
        <label htmlFor="pd">The day</label>
        <input id="pd" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} min={new Date().toISOString().slice(0, 10)} />
        <label className="row" style={{ minHeight: 44 }}>
          <input type="checkbox" checked={seal} onChange={(e) => setSeal(e.target.checked)} style={{ width: 22, height: 22 }} />
          <span>Seal the pot until this day (UTC)</span>
        </label>
      </div>
      <div className="field">
        <label htmlFor="bk">What goes in the pot</label>
        <select id="bk" className="select" value={basket} onChange={(e) => setBasket(e.target.value)}>
          {BOXES.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
        </select>
        <span className="hint">Gold works for guests everywhere, including where tokenized stocks aren&apos;t offered.</span>
      </div>
      <div className="field">
        <label htmlFor="goal">Goal in dollars (optional)</label>
        <input id="goal" className="input" inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="500" />
        <span className="hint">Pots hold up to $1,000 during the beta.</span>
      </div>
      <label className="row" style={{ minHeight: 44 }}>
        <input type="checkbox" checked={listed} onChange={(e) => setListed(e.target.checked)} style={{ width: 22, height: 22 }} />
        <span>Show this pot on the Keepsake home page</span>
      </label>
      {err && <div className="error-box" role="alert"><p>{err}</p></div>}
      <div className="stack" style={{ gap: 10 }}>
        <button className="btn btn-primary btn-lg" disabled={!ready || !!busy} onClick={() => create("device")}>{busy ?? "Open the pot with a practice wallet"}</button>
        {hasPhantom() && !busy && <button className="btn btn-quiet" disabled={!ready} onClick={() => create("phantom")}>Use Phantom (devnet)</button>}
        {!ready && !busy && <p className="small faint">{names.trim().length < 2 ? "Add the names first." : "Pick a day after today to seal the pot."}</p>}
      </div>
    </div>
  );
}
