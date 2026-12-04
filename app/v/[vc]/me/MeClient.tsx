"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import Sheet from "@/components/Sheet";
import { post, savedGifts, signServerTx, type SavedGift } from "@/lib/client";
import { deviceWallet, hasPhantom, phantomWallet, short } from "@/lib/wallet";
import { formatFiat } from "@/lib/fiat";

type Status = {
  address: string; state: string; basket: string; short: string; valueNow: number | null; usdAtGift: number; createdTs: number; unlockTs: number;
  sender: string; openedBy: string | null; proof: string | null; potSlug: string | null;
};

const LABEL: Record<string, string> = {
  ready: "Waiting to be opened", sealed: "Sealed", accepted: "Accepted, opens on its date", opened: "Opened", cancelled: "Cancelled",
  emptied: "Emptied by the issuer", paused: "Paused by the issuer", gone: "Closed", unknown: "Network unavailable",
};
const TABS = [["sent", "Sent"], ["received", "Received"], ["pots", "Pots"]] as const;
type Tab = (typeof TABS)[number][0];

export default function MeClient({ fiat }: { fiat: string }) {
  const [tab, setTab] = useState<Tab>("sent");
  const [saved, setSaved] = useState<SavedGift[] | null>(null);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<SavedGift | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async (list: SavedGift[]) => {
    if (list.length === 0) return;
    try {
      const r = await post<{ gifts: Status[] }>("/api/me", { gifts: list.map((g) => g.gift), fiat });
      setStatus(Object.fromEntries(r.gifts.map((g) => [g.address, g])));
      setLoadErr(null);
    } catch {
      setLoadErr("We couldn't reach the network to check your gifts. Your list is still here; try again in a minute.");
    }
  }, [fiat]);

  useEffect(() => {
    const list = savedGifts();
    setSaved(list);
    load(list);
  }, [load]);

  const rows = (saved ?? []).filter((g) => (tab === "pots" ? g.kind === "pot" : g.kind !== "pot" && g.role === tab));

  const cancel = async (g: SavedGift) => {
    setErr(null);
    const st = status[g.gift];
    try {
      setBusy("Finding the wallet that sent it…");
      let w = deviceWallet(false);
      if (!w || (st && w.publicKey.toBase58() !== st.sender)) {
        if (!hasPhantom()) throw new Error("This gift was sent from a different wallet than the one in this browser, so it can't be cancelled here.");
        w = await phantomWallet();
        if (st && w.publicKey.toBase58() !== st.sender) throw new Error("This gift was sent from a different wallet, so it can't be cancelled here.");
      }
      setBusy("Building the cancellation…");
      const b = await post<{ tx: string }>(`/api/gift/${g.gift}`, { action: "cancel-build", sender: w.publicKey.toBase58() });
      setBusy("Signing…");
      const tx = await signServerTx(b.tx, w);
      setBusy("Sending the tokens back to you…");
      const r = await post<{ proof: string }>(`/api/gift/${g.gift}`, { action: "relay-cancel", tx });
      setDone(r.proof);
      setConfirm(null);
      await load(saved ?? []);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const copy = async (text: string, id: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(id); setTimeout(() => setCopied(null), 1600); } catch {}
  };

  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="chips" role="tablist" aria-label="Which gifts">
        {TABS.map(([id, l]) => {
          const n = (saved ?? []).filter((g) => (id === "pots" ? g.kind === "pot" : g.kind !== "pot" && g.role === id)).length;
          return <button key={id} role="tab" className="chip" aria-selected={tab === id} aria-controls="me-panel" id={`me-tab-${id}`} onClick={() => setTab(id)}>{l}{saved ? ` (${n})` : ""}</button>;
        })}
      </div>
      <div role="tabpanel" id="me-panel" aria-labelledby={`me-tab-${tab}`} className="stack" style={{ gap: 22 }}>
      {loadErr && <div className="error-box" role="alert"><p>{loadErr}</p></div>}
      {done && <p className="small" role="status">Cancelled. The tokens are back in your wallet. <a href={done} target="_blank" rel="noreferrer">See it on chain</a></p>}

      {saved == null ? (
        <div className="stack" aria-hidden="true">{[0, 1].map((i) => <div key={i} className="skel" style={{ height: 120 }} />)}</div>
      ) : rows.length === 0 ? (
        <Empty tab={tab} />
      ) : (
        <ul className="me-list">
          {rows.map((g) => {
            const st = status[g.gift];
            const frag = g.link.includes("#") ? g.link.split("#")[1] : null;
            const canCancel = tab === "sent" && st && (st.state === "ready" || st.state === "sealed") && g.kind !== "pot";
            return (
              <li key={g.gift + g.role} className="slip me-item">
                <div className="me-top">
                  <div className="stack" style={{ gap: 2 }}>
                    <strong>{g.kind === "pot" ? `${g.to}'s pot` : tab === "sent" ? `For ${g.to || "someone"}` : g.to ? `For ${g.to}` : "A gift you opened"}</strong>
                    <span className="small faint">{st?.short ?? g.basket}, {g.kind === "pot" ? "started" : tab === "sent" ? "sent" : "opened"} {new Date(g.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</span>
                  </div>
                  <span className={`badge ${st?.state === "opened" ? "ok" : st?.state === "cancelled" || st?.state === "emptied" ? "bad" : ""}`}>{st ? LABEL[st.state] ?? st.state : "Checking…"}</span>
                </div>
                <div className="me-value">
                  <span className="feed-amt tabular">{st ? formatFiat(st.valueNow, fiat) : "…"}</span>
                  {g.kind !== "pot" && <span className="small muted">now, given as ${g.usd.toFixed(2)}</span>}
                  {st?.state === "opened" && st.valueNow == null && <span className="small muted">opened: the value moved to their wallet</span>}
                </div>
                {st?.state === "sealed" && <p className="small muted">Opens {new Date(st.unlockTs * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</p>}
                <div className="row" style={{ gap: 8 }}>
                  {g.kind === "pot" && g.potSlug && <Link className="btn btn-quiet btn-sm" href={`/pot/${g.potSlug}`}>Pot page</Link>}
                  {tab !== "received" && frag && st?.state !== "opened" && st?.state !== "cancelled" && (
                    <button className="btn btn-quiet btn-sm" onClick={() => copy(g.link, g.gift)}>{copied === g.gift ? "Copied" : g.kind === "pot" ? "Copy the couple's link" : "Copy the gift link"}</button>
                  )}
                  {tab === "sent" && frag && g.kind !== "pot" && st?.state !== "opened" && st?.state !== "cancelled" && <Link className="btn btn-quiet btn-sm" href={`/card/${g.gift}#${frag}`}>Print the card</Link>}
                  {tab === "received" && <Link className="btn btn-quiet btn-sm" href={`/g/${g.gift}`}>See the gift</Link>}
                  {canCancel && <button className="btn btn-quiet btn-sm" onClick={() => { setErr(null); setConfirm(g); }}>Cancel the gift</button>}
                  {st?.proof && <a className="small" href={`https://explorer.solana.com/tx/${st.proof}?cluster=devnet`} target="_blank" rel="noreferrer" style={{ alignSelf: "center" }}>Proof</a>}
                </div>
                {st?.openedBy && tab === "sent" && st.state === "opened" && <p className="small faint">Opened into wallet {short(st.openedBy)}</p>}
              </li>
            );
          })}
        </ul>
      )}
      </div>

      {confirm && (
        <Sheet title="Cancel this gift" onClose={() => !busy && setConfirm(null)}>
          <div className="stack" style={{ maxWidth: 560, margin: "0 auto" }}>
            <h2 style={{ fontSize: 26 }}>Cancel the gift for {confirm.to || "them"}?</h2>
            <p className="muted">The tokens go back to the wallet that sent them, and the link and card stop working. This can&apos;t be undone; to give again, you&apos;d send a new gift.</p>
            <p className="small faint">If they accept it before the cancellation lands, the cancellation fails and they keep the gift.</p>
            {err && <div className="error-box" role="alert"><p>{err}</p></div>}
            <div className="row">
              <button className="btn btn-primary" onClick={() => cancel(confirm)} disabled={!!busy}>{busy ?? "Yes, cancel and refund me"}</button>
              <button className="btn btn-quiet" onClick={() => setConfirm(null)} disabled={!!busy}>Keep the gift</button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function Empty({ tab }: { tab: Tab }) {
  const t = {
    sent: ["No gifts sent from this browser yet", "Pick something real, set an amount in your currency and wrap it. It takes about a minute.", "/send", "Send a gift"],
    received: ["No gifts opened in this browser yet", "When someone sends you a link or a card, open it here and it will be listed.", "/g/sample", "Open a sample gift"],
    pots: ["No pots started from this browser yet", "A pot is one link and one QR for a wedding or a new baby. Guests chip in from anywhere.", "/pot/new", "Start a group pot"],
  }[tab];
  return (
    <div className="slip status-card">
      <h2 style={{ fontSize: 20 }}>{t[0]}</h2>
      <p className="muted">{t[1]}</p>
      <div className="row"><Link className="btn btn-primary" href={t[2]}>{t[3]}</Link></div>
    </div>
  );
}
