"use client";
// Hourly price history for the last two weeks, in the viewer's currency (Coingecko market_chart/range, hourly).
import { useEffect, useMemo, useState } from "react";
import { formatFiat } from "@/lib/fiat";
import "./flows.css";

type Pts = [number, number][];
const W = 400, H = 150, PAD = 6;

export default function HistoryChart({ cg, fiat, name }: { cg: string; fiat: string; name: string }) {
  const [pts, setPts] = useState<Pts | null>(null);
  const [fail, setFail] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/quote/history?cg=${encodeURIComponent(cg)}&fiat=${fiat}&days=14`)
      .then((r) => r.json())
      .then((j) => {
        if (!live) return;
        const p = (j?.data?.points ?? j?.points ?? []) as Pts;
        if (p.length > 4) setPts(p); else setFail(true);
      })
      .catch(() => live && setFail(true));
    return () => { live = false; };
  }, [cg, fiat]);

  const g = useMemo(() => {
    if (!pts) return null;
    const vs = pts.map((p) => p[1]);
    const mn = Math.min(...vs), mx = Math.max(...vs), sp = mx - mn || 1;
    const x = (i: number) => PAD + ((W - PAD * 2) * i) / (pts.length - 1);
    const y = (v: number) => H - 14 - ((H - 34) * (v - mn)) / sp;
    const d = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p[1]).toFixed(1)}`).join("");
    return { d, x, y };
  }, [pts]);

  if (fail) return <p className="small muted">The hourly history is not available right now.</p>;
  if (!pts || !g) return <div className="fl-chart" style={{ aspectRatio: `${W}/${H}`, background: "var(--surface-2)", borderRadius: 14 }} aria-busy="true" />;
  const first = pts[0], last = pts[pts.length - 1];
  const i = hover ?? pts.length - 1;
  const fmtD = (t: number) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const k = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    setHover(Math.round(k * (pts.length - 1)));
  };
  return (
    <figure style={{ margin: 0, display: "grid", gap: 6 }}>
      <svg className="fl-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${name}, last 14 days, hourly, in ${fiat.toUpperCase()}. From ${formatFiat(first[1], fiat)} to ${formatFiat(last[1], fiat)}.`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
        <defs><linearGradient id="hc-a" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity=".22" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></linearGradient></defs>
        <path d={`${g.d}L${g.x(pts.length - 1)} ${H - 14}L${g.x(0)} ${H - 14}Z`} fill="url(#hc-a)" />
        <path d={g.d} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <line x1={g.x(i)} x2={g.x(i)} y1="4" y2={H - 14} stroke="var(--accent)" strokeOpacity=".5" />
        <circle cx={g.x(i)} cy={g.y(pts[i][1])} r="4" fill="var(--accent)" />
      </svg>
      <figcaption className="fl-chart-cap">
        <span>{fmtD(pts[i][0])}</span>
        <b style={{ color: "var(--ink)" }}>{formatFiat(pts[i][1], fiat)}</b>
      </figcaption>
    </figure>
  );
}
