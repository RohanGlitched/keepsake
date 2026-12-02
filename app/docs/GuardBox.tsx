"use client";
import { useState } from "react";

type Verdict = { mint: string; verdict: "real" | "practice" | "unknown" | "invalid"; headline: string; detail: string[] };

const EXAMPLES = [
  ["SPYx (real)", "XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W"],
  ["a practice token", "84ADvV2w8pCrim1i6x3rtotA3xrBP3mX8EntSDw6B17g"],
];

export default function GuardBox() {
  const [mint, setMint] = useState("");
  const [busy, setBusy] = useState(false);
  const [v, setV] = useState<Verdict | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const check = async (m: string) => {
    setBusy(true);
    setErr(null);
    setV(null);
    try {
      const r = await fetch(`/api/guard?mint=${encodeURIComponent(m.trim())}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "The check didn't work. Try again.");
      setV(j);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="slip stack guard-box">
      <form className="stack" style={{ gap: 10 }} onSubmit={(e) => { e.preventDefault(); check(mint); }}>
        <div className="field">
          <label htmlFor="mint">Check a token address</label>
          <input id="mint" className="input" value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Paste a Solana token address" autoComplete="off" spellCheck={false} />
          <span className="hint">We compare it with Coingecko&apos;s list of real issuer tokens and read the issuer&apos;s powers from Solana.</span>
        </div>
        <div className="row">
          <button className="btn btn-primary btn-sm" type="submit" disabled={busy || mint.trim().length < 32}>{busy ? "Checking…" : "Check it"}</button>
          {EXAMPLES.map(([l, m]) => <button key={m} type="button" className="link-btn small" onClick={() => { setMint(m); check(m); }}>Try {l}</button>)}
        </div>
      </form>
      {err && <div className="error-box" role="alert"><p>{err}</p></div>}
      {v && (
        <div className="stack" style={{ gap: 8 }} role="status">
          <span className={`badge ${v.verdict === "real" ? "ok" : v.verdict === "practice" ? "" : "bad"}`} style={{ justifySelf: "start" }}>
            {v.verdict === "real" ? "Real" : v.verdict === "practice" ? "Practice token" : v.verdict === "invalid" ? "Not a token" : "Not recognised"}
          </span>
          <strong>{v.headline}</strong>
          <ul className="muted">{v.detail.map((d) => <li key={d}>{d}</li>)}</ul>
          <p className="attr">
            <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a>.{" "}
            <a href="https://www.geckoterminal.com" target="_blank" rel="noreferrer">On-chain data provided by GeckoTerminal</a>
          </p>
        </div>
      )}
    </div>
  );
}
