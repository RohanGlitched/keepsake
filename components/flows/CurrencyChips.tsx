"use client";
import { useRouter } from "next/navigation";
import { FIATS, fiatName } from "@/lib/fiat";
import "./flows.css";

const POPULAR = ["inr", "aed", "gbp", "ngn", "usd"];

/** Switch the currency a gift is shown in: a few common ones as chips, the rest in a list. */
export default function CurrencyChips({ value }: { value: string }) {
  const router = useRouter();
  const set = (c: string) => {
    document.cookie = `keepsake.cur=${c}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  };
  const chips = [value, ...POPULAR.filter((c) => c !== value)].slice(0, 5);
  return (
    <div className="fl-currency" role="group" aria-label="Show the gift in">
      <div className="chips">
        {chips.map((c) => <button key={c} className="chip" aria-pressed={c === value} onClick={() => set(c)} title={fiatName(c)}>{c.toUpperCase()}</button>)}
      </div>
      <label className="sr-only" htmlFor="more-cur">More currencies</label>
      <select id="more-cur" className="select select-inline" value="" onChange={(e) => e.target.value && set(e.target.value)} aria-label="More currencies">
        <option value="">More…</option>
        {FIATS.map((f) => <option key={f.code} value={f.code}>{f.code.toUpperCase()}: {f.name}</option>)}
      </select>
    </div>
  );
}
