"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Row, VerifyResult } from "@/lib/verify-client";
import "./verify-on-chain.css";

type Props = {
  /** The gift (or pot) account address: the id in /g/<id>. */
  address?: string;
  /** Optional 64-hex receipt hash. If omitted, the hash stored in the account is used. */
  receiptHash?: string;
  kind?: "gift" | "pot";
  /** Open and run the checks straight away (used by /verify). */
  defaultOpen?: boolean;
};

const MARK = { pass: "✓", fail: "✕", warn: "!", skip: "–" } as const;
const WORD = { pass: "Passed", fail: "Failed", warn: "Could not confirm", skip: "Skipped" } as const;

export default function VerifyOnChain({ address, receiptHash, kind = "gift", defaultOpen = false }: Props) {
  const uid = useId();
  const [open, setOpen] = useState(defaultOpen);
  const [rows, setRows] = useState<Row[]>([]);
  const [res, setRes] = useState<VerifyResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const started = useRef("");
  const key = `${address ?? ""}|${receiptHash ?? ""}`;

  const run = useCallback(async () => {
    setBusy(true); setErr(""); setRows([]); setRes(null);
    try {
      // Loaded on demand so the page itself never waits for web3.js or the RPC.
      const m = await import("@/lib/verify-client");
      const out = await m.verifyGift({ address, receiptHash, origin: window.location.origin }, (r) => setRows((p) => [...p.filter((x) => x.id !== r.id), r]));
      setRes(out); setRows(out.rows);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong while checking.");
    } finally { setBusy(false); }
  }, [address, receiptHash]);

  useEffect(() => {
    if (open && started.current !== key) { started.current = key; void run(); }
  }, [open, key, run]);

  const tone = (() => {
    if (busy) return { cls: "", text: "Reading devnet from your browser…" };
    if (err) return { cls: "bad", text: err };
    if (!rows.length) return { cls: "", text: "" };
    const f = rows.filter((r) => r.state === "fail").length, w = rows.filter((r) => r.state === "warn").length, p = rows.filter((r) => r.state === "pass").length;
    if (f) return { cls: "bad", text: `${f} of ${rows.length} checks failed` };
    if (w) return { cls: "warn", text: `${p} passed, ${w} could not be confirmed` };
    return { cls: "ok", text: `All ${p} checks passed` };
  })();

  const order = ["owner", "fields", "vault", "receipt", "upgrade"];
  const sorted = rows.slice().sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));

  return (
    <section className="vc" aria-label={`Check this ${kind} on Solana devnet`}>
      <button type="button" className="vc-head" aria-expanded={open} aria-controls={`${uid}-body`} onClick={() => setOpen((o) => !o)}>
        <span className="vc-ic" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.500-7-10V6l7-3z" /><path d="M9 12l2 2 4-4" /></svg>
        </span>
        <span className="vc-title">
          <b>Check it yourself on Solana devnet</b>
          <span>Your browser asks a public node. Nothing here comes from our server.</span>
        </span>
        <svg className="vc-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="vc-body" id={`${uid}-body`}>
          <div className={`vc-status s-${tone.cls}`} role="status" aria-live="polite">
            {busy && <span className="vc-spin" aria-hidden="true" />}
            <span>{tone.text}</span>
          </div>
          {sorted.length > 0 && (
            <ul className="vc-rows">
              {sorted.map((r) => (
                <li key={r.id} className={`vc-row s-${r.state}`}>
                  <span className="vc-mark" aria-hidden="true">{MARK[r.state]}</span>
                  <span className="vc-label">
                    <span><span className="sr-only">{WORD[r.state]}: </span>{r.label}</span>
                    {r.href && <a href={r.href} target={r.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer noopener">{r.href.startsWith("http") ? "Open in Explorer" : "Open receipt"}<span className="sr-only"> for {r.label}</span></a>}
                  </span>
                  <span className="vc-detail">{r.detail}</span>
                </li>
              ))}
            </ul>
          )}
          {res && res.txs.length > 0 && (
            <div>
              <h3 className="vc-sub" id={`${uid}-tx`}>Latest transactions</h3>
              <ul className="vc-txs" aria-labelledby={`${uid}-tx`}>
                {res.txs.map((t) => (
                  <li key={t.signature}>
                    <a href={t.href} target="_blank" rel="noreferrer noopener">
                      <code>{t.signature.slice(0, 10)}…{t.signature.slice(-6)}</code>
                      <span className="faint">{t.when ? new Date(t.when * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "time unknown"}{t.failed ? ", failed" : ""}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="vc-foot">
            <p>Reads {`https://api.devnet.solana.com`} directly. Devnet is a practice network: nothing here is real money.</p>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => { started.current = key; void run(); }} disabled={busy}>{busy ? "Checking…" : "Check again"}</button>
          </div>
        </div>
      )}
    </section>
  );
}
