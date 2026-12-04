"use client";
import { useId, useRef, useState } from "react";
import "./flows.css";

export type Choice = { code: string; label: string; sub?: string };

/** A designed replacement for a long native select: a button showing the choice, and a searchable sheet. */
export default function ChoiceSheet({ items, value, onChange, title, search, id }: { items: Choice[]; value: string; onChange: (code: string) => void; title: string; search: string; id?: string }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const uid = useId();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const cur = items.find((i) => i.code === value);
  const list = items.filter((i) => !q.trim() || `${i.label} ${i.sub ?? ""} ${i.code}`.toLowerCase().includes(q.trim().toLowerCase()));
  const pick = (c: string) => { dlg.current?.close(); setOpen(false); onChange(c); };
  return (
    <>
      <button type="button" id={id} className="select fl-choice-btn" aria-haspopup="dialog" onClick={() => { setQ(""); setOpen(true); dlg.current?.showModal(); }}>
        <span>{cur ? cur.label : value}{cur?.sub ? <small> {cur.sub}</small> : null}</span>
        <span aria-hidden="true" className="fl-choice-chev" />
      </button>
      <dialog ref={dlg} className="fl-cursheet" aria-labelledby={`${uid}h`} onClose={() => setOpen(false)} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
        <div className="fl-cursheet-in">
          <header><h2 id={`${uid}h`}>{title}</h2><button type="button" className="btn btn-quiet" onClick={() => dlg.current?.close()}>Close</button></header>
          <div className="search">
            <label className="sr-only" htmlFor={`${uid}q`}>{search}</label>
            <input id={`${uid}q`} className="input" type="search" placeholder={search} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
          </div>
          <ul>
            {open && list.map((i) => (
              <li key={i.code}><button type="button" onClick={() => pick(i.code)} aria-current={i.code === value ? "true" : undefined}><span>{i.label}</span><span>{i.sub ?? i.code.toUpperCase()}</span></button></li>
            ))}
            {open && !list.length && <li className="small muted" style={{ padding: 12 }}>Nothing matches that.</li>}
          </ul>
        </div>
      </dialog>
    </>
  );
}
