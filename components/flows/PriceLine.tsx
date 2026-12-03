"use client";
// The live price line for a token in the viewer's currency, drawn as a small SVG path. Used in the /send preview.
import { useEffect, useMemo, useState } from "react";

const cache = new Map<string, number[]>();

export function usePriceLine(cg: string | undefined, fiat: string, days = 30) {
  const key = `${cg}:${fiat}:${days}`;
  const [vals, setVals] = useState<number[] | null>(cache.get(key) ?? null);
  useEffect(() => {
    if (!cg) { setVals(null); return; }
    const hit = cache.get(key);
    if (hit) { setVals(hit); return; }
    let live = true;
    fetch(`/api/quote/history?cg=${encodeURIComponent(cg)}&fiat=${fiat}&days=${days}`)
      .then((r) => r.json())
      .then((j) => {
        const pts = (j?.points ?? j?.data?.points ?? []) as [number, number][];
        if (!live || pts.length < 5) return;
        const step = Math.max(1, Math.floor(pts.length / 90));
        const v = pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map((p) => p[1]);
        cache.set(key, v);
        setVals(v);
      })
      .catch(() => {});
    return () => { live = false; };
  }, [cg, fiat, days, key]);
  return vals;
}

export function pathFor(vals: number[], x0: number, x1: number, y0: number, y1: number) {
  const mn = Math.min(...vals), mx = Math.max(...vals), sp = mx - mn || 1;
  return vals.map((v, i) => `${i ? "L" : "M"}${(x0 + ((x1 - x0) * i) / (vals.length - 1)).toFixed(1)} ${(y1 - ((y1 - y0) * (v - mn)) / sp).toFixed(1)}`).join("");
}

/** The line, sized to sit on a pass (same coordinates as the pass's own engraving). */
export function PassLine({ vals }: { vals: number[] | null }) {
  const d = useMemo(() => (vals && vals.length > 4 ? pathFor(vals, -6, 366, 64, 152) : null), [vals]);
  if (!d) return null;
  return (
    <svg className="ln" viewBox="0 0 400 252.2" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" stroke="var(--ln-lo)" strokeOpacity=".38" strokeWidth="3.4" strokeLinecap="round" transform="translate(0 1.6)" />
      <path d={d} fill="none" stroke="var(--ln-hi)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function MiniLine({ vals, color }: { vals: number[] | null; color: string }) {
  const d = useMemo(() => (vals && vals.length > 4 ? pathFor(vals, 2, 58, 6, 26) : null), [vals]);
  return (
    <svg viewBox="0 0 60 32" width="60" height="32" aria-hidden="true" style={{ display: "block" }}>
      {d && <path d={d} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}
