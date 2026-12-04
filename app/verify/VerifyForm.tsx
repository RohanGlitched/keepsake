"use client";
import { useState } from "react";
import VerifyOnChain from "@/components/VerifyOnChain";
import { parseTarget } from "@/lib/verify-client";

export default function VerifyForm() {
  const [text, setText] = useState("");
  const [target, setTarget] = useState<{ address?: string; receiptHash?: string } | null>(null);
  const [err, setErr] = useState("");
  const [n, setN] = useState(0);

  function go(e: React.FormEvent) {
    e.preventDefault();
    const t = parseTarget(text);
    if (!t) { setErr("That isn't a gift address, a gift link or a receipt hash. Paste the long code from the gift link (after /g/), or a 64-character receipt hash."); setTarget(null); return; }
    setErr(""); setTarget(t); setN((x) => x + 1);
  }

  return (
    <div className="vc-form">
      <form onSubmit={go} className="vc-form" noValidate>
        <label htmlFor="vf-in" className="small" style={{ fontWeight: 600 }}>Gift link, gift or pot address, or receipt hash</label>
        <div className="row2">
          <input id="vf-in" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="https://keepsake-seven-nu.vercel.app/g/… or a receipt hash" autoComplete="off" spellCheck={false} aria-describedby={err ? "vf-err" : undefined} aria-invalid={err ? true : undefined} />
          <button className="btn btn-primary" type="submit">Check</button>
        </div>
        {err && <p id="vf-err" role="alert" className="small neg">{err}</p>}
      </form>
      {target && <VerifyOnChain key={n} address={target.address} receiptHash={target.receiptHash} defaultOpen />}
    </div>
  );
}
