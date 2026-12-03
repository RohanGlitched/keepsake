"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { deviceWallet, hasPhantom, phantomWallet, type GiftWallet } from "@/lib/wallet";
import { post, signServerTx } from "@/lib/client";
import { formatFiat } from "@/lib/fiat";

type Slip = { name: string; note: string; usd: number; ts: number; proof: string; value: number | null };

export default function PotClient(p: { slug: string; gift: string; organiser: string; fiat: string; country: string; open: boolean; closed: boolean; basketShort: string; initialWall: Slip[] }) {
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

  useEffect(() => {
    setPhantom(hasPhantom());
    setMine(deviceWallet(false));
    const t = setInterval(async () => {
      try {
        const r = await fetch(`/api/pot/${p.slug}?fiat=${p.fiat}`, { cache: "no-store" });
        if (r.ok) { const j = await r.json(); setWall(j.wall); setClosed(j.potClosed); }
      } catch {}
    }, 10_000);
    return () => clearInterval(t);
  }, [p.slug, p.fiat]);

  const chip = async (kind: "device" | "phantom") => {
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
      const j = await (await fetch(`/api/pot/${p.slug}?fiat=${p.fiat}&_=${Date.now()}`, { cache: "no-store" })).json();
      setWall(j.wall);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const closePot = async () => {
    if (!mine || !confirm("Close the pot to new chip-ins? Guests won't be able to add more. This can't be undone.")) return;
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

  const isOrganiser = mine && mine.publicKey.toBase58() === p.organiser;

  return (
    <div className="stack" style={{ width: "100%", maxWidth: 520, gap: 18 }}>
      {p.open && !closed ? (
        <div className="envelope">
          <div className="inner stack">
            <h2 style={{ fontSize: 24 }}>Chip in</h2>
            <div className="chips" role="group" aria-label="Amount">
              {[10, 25, 50].map((u) => <button key={u} className="chip" aria-pressed={usd === u} onClick={() => setUsd(u)}>${u}</button>)}
            </div>
            <div className="field">
              <label htmlFor="gn">Your name</label>
              <input id="gn" className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Rhea" />
            </div>
            <div className="field">
              <label htmlFor="gnote">A short note (shown on the pot&apos;s wall)</label>
              <input id="gnote" className="input" value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} placeholder="To many happy years" />
            </div>
            <button className="btn btn-primary btn-lg btn-block" onClick={() => chip("device")} disabled={!!busy}>{busy ?? `Chip in $${usd}`}</button>
            {phantom && !busy && <button className="link-btn" onClick={() => chip("phantom")}>Chip in with Phantom (devnet)</button>}
            <p className="small faint">Practice mode: a practice token stands in for the purchase, priced off the real one. Nothing is charged.</p>
            {fresh && <p className="small" role="status">In the pot. <a href={`https://explorer.solana.com/tx/${fresh}?cluster=devnet`} target="_blank" rel="noreferrer">See your chip-in on chain</a></p>}
            {err && <div className="error-box" role="alert"><p>{err}</p></div>}
          </div>
        </div>
      ) : (
        <div className="slip status-card"><p>{p.open ? "The organiser has closed this pot to new chip-ins." : "This pot has been opened by the couple."}</p></div>
      )}

      <div className="stack">
        <h2 style={{ fontSize: 24 }}>The wall</h2>
        {wall.length === 0 ? (
          <p className="muted">No chip-ins yet. Be the first: your slip goes at the top.</p>
        ) : (
          <ul className="wall">
            {wall.map((s, i) => (
              <li key={s.proof} className={`slip ${i === 0 && fresh ? "drop-in" : ""}`}>
                <strong>{s.name}</strong>
                {s.note && <span className="hand" style={{ fontSize: 20 }}>{s.note}</span>}
                <span className="small muted tabular">{formatFiat(s.value, p.fiat)} of {p.basketShort} <a href={s.proof} target="_blank" rel="noreferrer">proof</a></span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {isOrganiser && p.open && (
        <div className="slip stack">
          <h3>You organised this pot</h3>
          <p className="small muted">The claim link for the couple is under My gifts in this browser.</p>
          {!closed && <button className="btn btn-quiet" onClick={closePot} disabled={!!busy}>Close to new chip-ins</button>}
        </div>
      )}
    </div>
  );
}
