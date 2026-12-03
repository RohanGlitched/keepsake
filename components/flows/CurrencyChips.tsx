"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FIATS, fiatName } from "@/lib/fiat";
import "./flows.css";

const POPULAR = ["inr", "aed", "gbp", "ngn", "usd"];

/** Switch the currency a gift is shown in: a few common ones as chips, and a searchable sheet for the rest. */
export default function CurrencyChips({ value }: { value: string }) {
  const router = useRouter();
  const dlg = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const set = (c: string) => {
    document.cookie = `keepsake.cur=${c}; path=/; max-age=31536000; samesite=lax`;
    dlg.current?.close();
    router.refresh();
  };
  const chips = [value, ...POPULAR.filter((c) => c !== value)].slice(0, 4);
  const list = FIATS.filter((f) => !q.trim() || `${f.code} ${f.name}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="fl-currency" role="group" aria-label="Show the gift in">
      <div className="chips">
        {chips.map((c) => <button key={c} className="chip" aria-pressed={c === value} onClick={() => set(c)} title={fiatName(c)}>{c.toUpperCase()}</button>)}
        <button className="chip" aria-haspopup="dialog" onClick={() => { setQ(""); dlg.current?.showModal(); }}>More</button>
      </div>
      <dialog ref={dlg} className="fl-cursheet" aria-labelledby="cur-h" onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
        <div className="fl-cursheet-in">
          <header>
            <h2 id="cur-h">Show it in</h2>
            <button className="btn btn-quiet" onClick={() => dlg.current?.close()}>Close</button>
          </header>
          <div className="search">
            <label className="sr-only" htmlFor="cur-q">Search currencies</label>
            <input id="cur-q" className="input" type="search" placeholder="Search 73 currencies" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
          </div>
          <ul>
            {list.map((f) => (
              <li key={f.code}><button onClick={() => set(f.code)} aria-current={f.code === value ? "true" : undefined}><span>{f.name}</span><span>{f.code.toUpperCase()}</span></button></li>
            ))}
            {!list.length && <li className="small muted" style={{ padding: 12 }}>No currency matches that.</li>}
          </ul>
        </div>
      </dialog>
    </div>
  );
}
