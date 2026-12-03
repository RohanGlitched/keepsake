"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { deviceWallet, hasPhantom, phantomWallet, type GiftWallet } from "@/lib/wallet";
import { post, signServerTx } from "@/lib/client";
import { formatFiat } from "@/lib/fiat";
import { dialToUrl, potActionUrl, solanaPayUrl } from "@/lib/actions";
import Details from "@/components/flows/Details";
import IssuerNote from "@/components/flows/IssuerNote";
import { PRACTICE_LINE } from "@/components/flows/copy";
import Pass, { type PassAsset } from "@/components/Pass";
import CapabilityBanner from "@/components/flows/CapabilityBanner";
import "@/components/flows/flows.css";

type Slip = { name: string; note: string; usd: number; ts: number; proof: string; value: number | null };
const AMOUNTS = [10, 25, 50];

type Head = { asset: PassAsset; values: number[]; times: number[]; name: string; forLine: string; pill: string; total: number | null; guests: number; ui: number; goalLocal: number | null; gold: boolean; basketShort: string; gramsPerUnit: number };

export default function PotClient(p: { head: Head; slug: string; gift: string; organiser: string; fiat: string; country: string; open: boolean; closed: boolean; basketShort: string; rate: number | null; issuer: string | null; initialWall: Slip[] }) {
  const router = useRouter();
  const [usd, setUsd] = useState(25);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [wall, setWall] = useState<Slip[]>(p.initialWall);
  const [fresh, setFresh] = useState<string | null>(null);
  const [mine, setMine] = useState<GiftWallet | null>(null);
  const [phantom, setPhantom] = useState(false);
  const [closed, setClosed] = useState(p.closed);
  const [total, setTotal] = useState<number | null>(p.head.total);
  const [guests, setGuests] = useState(p.head.guests);
  const [ui, setUi] = useState(p.head.ui);
  // Right after our own chip-in the chain can lag behind: keep the larger of what we know and what the server says.
  const hold = useRef({ until: 0, total: 0, guests: 0 });
  const take = (j: { wall: Slip[]; potClosed: boolean; total: number | null; contributors: number; tokenUi: number }) => {
    setWall(j.wall);
    setClosed(j.potClosed);
    const holding = Date.now() < hold.current.until;
    if (j.total != null) setTotal(holding ? Math.max(j.total, hold.current.total) : j.total);
    const g = Math.max(j.contributors ?? 0, j.wall.length);
    setGuests(holding ? Math.max(g, hold.current.guests) : g);
    if (j.tokenUi != null) setUi((u) => (holding ? Math.max(u, j.tokenUi) : j.tokenUi));
  };
  const bump = () => {
    const nt = (total ?? 0) + usd * rate;
    hold.current = { until: Date.now() + 30_000, total: nt, guests: guests + 1 };
    setTotal(nt);
    setGuests(guests + 1);
  };
  const [cancelled, setCancelled] = useState(false);
  const [share, setShare] = useState<{ link: string; qr: string; payQr: string; blink: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const rate = p.rate ?? 1;
  const local = (u: number) => formatFiat(Math.round(u * rate), p.fiat);

  useEffect(() => {
    setPhantom(hasPhantom());
    setMine(deviceWallet(false));
    const link = `${location.origin}/pot/${p.slug}`;
    const action = potActionUrl(location.origin, p.slug);
    Promise.all([QRCode.toDataURL(link, { margin: 1, width: 320, color: { dark: "#0f1222", light: "#ffffff" } }), QRCode.toDataURL(solanaPayUrl(action), { margin: 1, width: 320, color: { dark: "#0f1222", light: "#ffffff" } })])
      .then(([qr, payQr]) => setShare({ link, qr, payQr, blink: dialToUrl(action) }))
      .catch(() => {});
    const poll = async () => {
      try {
        const r = await fetch(`/api/pot/${p.slug}?fiat=${p.fiat}&_=${Date.now()}`, { cache: "no-store" });
        if (r.ok) take(await r.json());
      } catch {}
    };
    poll();
    const t = setInterval(poll, 10_000);
    return () => clearInterval(t);
  }, [p.slug, p.fiat]);

  const refresh = async () => {
    const j = await (await fetch(`/api/pot/${p.slug}?fiat=${p.fiat}&_=${Date.now()}`, { cache: "no-store" })).json();
    take(j);
    router.refresh();
  };

  // No wallet, no crypto: Keepsake makes a one-time practice wallet on the server and drops the chip-in in.
  const chipPractice = async () => {
    setErr(null);
    try {
      setBusy("Dropping it in the pot…");
      const r = await post<{ signature: string }>("/api/practice/chip", { slug: p.slug, usd, name: name.trim() || "A guest", note: note.trim(), country: p.country });
      setFresh(r.signature);
      setNote("");
      bump();
      await refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const chipWallet = async (kind: "device" | "phantom") => {
    setErr(null);
    try {
      setBusy("Getting your wallet ready…");
      const w = kind === "phantom" ? await phantomWallet() : deviceWallet(true)!;
      setBusy("Building your chip-in…");
      const b = await post<{ tx: string }>(`/api/pot/${p.slug}`, { action: "build", contributor: w.publicKey.toBase58(), usd, name: name.trim() || "A guest", note: note.trim(), country: p.country });
      setBusy("Signing…");
      const tx = await signServerTx(b.tx, w);
      setBusy("Dropping it in the pot…");
      const r = await post<{ signature: string }>(`/api/pot/${p.slug}`, { action: "submit", contributor: w.publicKey.toBase58(), usd, tx });
      setFresh(r.signature);
      setNote("");
      bump();
      await refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const closePot = async () => {
    if (!mine || !confirm("Close the pot to new chip-ins? Guests will not be able to add more. This cannot be undone.")) return;
    setBusy("Closing the pot…");
    setErr(null);
    try {
      const b = await post<{ tx: string }>(`/api/gift/${p.gift}`, { action: "close-pot-build", sender: mine.publicKey.toBase58() });
      const tx = await signServerTx(b.tx, mine);
      await post(`/api/gift/${p.gift}`, { action: "relay-close-pot", tx });
      setClosed(true);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const cancelPot = async () => {
    if (!mine || !confirm("Cancel the pot and pay every guest back their own share? This cannot be undone.")) return;
    setBusy("Cancelling and paying guests back…");
    setErr(null);
    try {
      const b = await post<{ tx: string }>(`/api/pot/${p.slug}`, { action: "cancel-build", sender: mine.publicKey.toBase58() });
      const tx = await signServerTx(b.tx, mine);
      await post(`/api/pot/${p.slug}`, { action: "relay-cancel", sender: mine.publicKey.toBase58(), tx });
      setCancelled(true);
      setClosed(true);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const isOrganiser = mine && mine.publicKey.toBase58() === p.organiser;
  const acceptingChips = p.open && !closed && !cancelled;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <Pass
        asset={p.head.asset}
        values={p.head.values}
        times={p.head.times}
        fiat={p.fiat}
        given={total ?? 0}
        amountText={formatFiat(total, p.fiat)}
        chip={`${guests} ${guests === 1 ? "guest" : "guests"}`}
        name={p.head.name}
        forLine={p.head.forLine}
        state="opened"
        pill={p.head.pill}
        scrub={false}
        label={`The pot holds ${formatFiat(total, p.fiat)} so far, from ${guests} ${guests === 1 ? "guest" : "guests"}.`}
      />
      <div className="stack" style={{ gap: 8 }} aria-live="polite">
        <p className="muted">{p.head.gold ? `${(ui * p.head.gramsPerUnit).toFixed(2)} g of gold` : `of ${p.head.basketShort}`} so far, from {guests} {guests === 1 ? "guest" : "guests"}. Shown in {p.fiat.toUpperCase()}; every guest sees it in their own money.</p>
        {p.head.goalLocal && total != null && (
          <>
            <div className="fl-goal" role="img" aria-label={`${Math.round((total / p.head.goalLocal) * 100)}% of the goal`}><span style={{ width: `${Math.min(100, (total / p.head.goalLocal) * 100)}%` }} /></div>
            <span className="small fl-faint">Goal {formatFiat(p.head.goalLocal, p.fiat)}</span>
          </>
        )}
      </div>
      <CapabilityBanner />
      {acceptingChips ? (
        <div className="fl-card">
          <h2 style={{ fontSize: 24 }}>Chip in</h2>
          <p className="muted">Pick an amount, add your name and a line for the wall. Practice chip-ins need no wallet or sign-up. Real ones will need USDC on Solana; card payment is planned, not built yet.</p>
          <div className="fl-amounts" role="group" aria-label="Amount">
            {AMOUNTS.map((u) => <button key={u} className="chip" aria-pressed={usd === u} onClick={() => setUsd(u)}>{local(u)}</button>)}
          </div>
          <div className="field">
            <label htmlFor="gn">Your name</label>
            <input id="gn" className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Rhea" />
          </div>
          <div className="field">
            <label htmlFor="gnote">A short note for the wall</label>
            <input id="gnote" className="input" value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} placeholder="To many happy years" />
            <span className="hint">Everyone who visits this page can read it, like a guest book.</span>
          </div>
          <IssuerNote issuer={p.issuer} />
          <button className="btn btn-primary btn-lg btn-block" onClick={chipPractice} disabled={!!busy}>{busy ?? `Chip in ${local(usd)}`}</button>
          <p className="small fl-faint">{PRACTICE_LINE} You are chipping in practice money, and it shows on the wall like a real one.</p>
          {fresh && <p className="fl-note" role="status"><span><strong>It is in the pot.</strong> Your slip is on the wall below. <a href={`https://explorer.solana.com/tx/${fresh}?cluster=devnet`} target="_blank" rel="noreferrer">See it on the Solana test network</a></span></p>}
          {err && <div className="fl-error" role="alert"><p>{err}</p></div>}
          <Details title="How a guest pays for real">
            <ol className="fl-steps-n">
              <li><span><strong>Get dollars as USDC.</strong> Buy USDC on a crypto exchange that serves your country.</span></li>
              <li><span><strong>Send it on the Solana network</strong> to this pot: scan the payment code below with a wallet app, or open the chip-in as a Blink.</span></li>
              <li><span><strong>Your name lands on the wall</strong> with your note, and the pot total goes up.</span></li>
            </ol>
            <p className="small muted">Card and bank payment are planned, not built yet. Practice chip-ins above need none of this.</p>
          </Details>
          <Details title="Other ways to chip in">
            <p className="small muted">If you already use a Solana wallet, you can chip in from it. The real version takes dollars (USDC) from a Solana wallet. Paying by card or bank is planned, not built yet.</p>
            {phantom && <button className="btn btn-quiet" onClick={() => chipWallet("phantom")} disabled={!!busy}>Chip in with Phantom (test network)</button>}
            <button className="btn btn-quiet" onClick={() => chipWallet("device")} disabled={!!busy}>Chip in from a practice wallet on this device</button>
            {share && (
              <div className="fl-qr-wrap">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="fl-qr" src={share.payQr} alt="Solana Pay QR code to chip in from a wallet app" />
                <div className="stack" style={{ gap: 8 }}>
                  <p className="small muted">Scan with a Solana wallet app, or open the chip-in as a Blink.</p>
                  <a className="btn btn-quiet" href={share.blink} target="_blank" rel="noreferrer">Open as a Blink</a>
                </div>
              </div>
            )}
          </Details>
        </div>
      ) : (
        <div className="fl-card fl-status"><p>{cancelled ? "This pot was cancelled and every guest was paid back their share." : p.open ? "The organiser has closed this pot to new chip-ins." : "This pot has been opened by the couple."}</p></div>
      )}

      <div className="stack">
        <h2 style={{ fontSize: 24 }}>The wall</h2>
        {wall.length === 0 ? (
          <p className="muted">No chip-ins yet. Be the first: your slip goes at the top.</p>
        ) : (
          <ul className="fl-wall">
            {wall.map((s, i) => (
              <li key={s.proof} className={i === 0 && fresh ? "fresh" : ""}>
                <span className="n">{s.name}</span>
                {s.note && <span className="m">{s.note}</span>}
                <span className="a">{formatFiat(s.value, p.fiat)} of {p.basketShort} <a href={s.proof} target="_blank" rel="noreferrer">proof</a></span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {share && (
        <div className="fl-card">
          <h3>Share this pot</h3>
          <p className="muted small">Anyone with a phone camera can scan this to reach the pot page.</p>
          <div className="fl-qr-wrap">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="fl-qr" src={share.qr} alt="QR code for this pot page" />
            <div className="stack" style={{ gap: 8 }}>
              <button className="btn btn-quiet" onClick={() => navigator.clipboard?.writeText(share.link).then(() => setCopied(true)).catch(() => {})}>{copied ? "Copied" : "Copy the pot link"}</button>
              <a className="btn btn-quiet" href={`https://wa.me/?text=${encodeURIComponent("Chip in to our pot: " + share.link)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a>
            </div>
          </div>
        </div>
      )}

      {isOrganiser && p.open && !cancelled && (
        <div className="fl-card">
          <h3>You organised this pot</h3>
          <p className="small muted">The private claim link for the couple is under <a href="/me">My gifts</a> in this browser.</p>
          <div className="row">
            {!closed && <button className="btn btn-quiet" onClick={closePot} disabled={!!busy}>Close to new chip-ins</button>}
            <button className="btn btn-quiet" onClick={cancelPot} disabled={!!busy}>Cancel and pay everyone back</button>
          </div>
          {err && <div className="fl-error" role="alert"><p>{err}</p></div>}
        </div>
      )}
    </div>
  );
}
