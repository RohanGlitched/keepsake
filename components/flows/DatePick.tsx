"use client";
// A date field that is three plain selects (day, month, year): works the same on every phone and keyboard.
import { useState } from "react";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default function DatePick({ value, onChange, label }: { value: string; onChange: (iso: string) => void; label: string }) {
  const now = new Date();
  const [parts, setParts] = useState<[number, number, number]>(() => (value ? (value.split("-").map(Number) as [number, number, number]) : [0, 0, 0]));
  const years = Array.from({ length: 21 }, (_, i) => now.getUTCFullYear() + i);
  const [Y, M, D] = parts;
  const dim = new Date(Date.UTC(Y || now.getUTCFullYear(), M || 1, 0)).getUTCDate();
  const set = (yy: number, mm: number, dd: number) => {
    const day = dd ? Math.min(dd, new Date(Date.UTC(yy || now.getUTCFullYear(), mm || 1, 0)).getUTCDate()) : 0;
    setParts([yy, mm, day]);
    onChange(yy && mm && day ? `${yy}-${String(mm).padStart(2, "0")}-${String(day).padStart(2, "0")}` : "");
  };
  return (
    <fieldset className="fl-date" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <legend className="label">{label}</legend>
      <div className="fl-date-row">
        <select className="select" aria-label="Day" value={D || ""} onChange={(e) => set(Y, M, Number(e.target.value))}>
          <option value="">Day</option>
          {Array.from({ length: dim }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <select className="select" aria-label="Month" value={M || ""} onChange={(e) => set(Y, Number(e.target.value), D)}>
          <option value="">Month</option>
          {MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
        </select>
        <select className="select" aria-label="Year" value={Y || ""} onChange={(e) => set(Number(e.target.value), M, D)}>
          <option value="">Year</option>
          {years.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </div>
    </fieldset>
  );
}
