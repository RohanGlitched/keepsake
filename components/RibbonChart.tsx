"use client";
import { useMemo, useRef } from "react";
import { layout, smoothPath } from "@/lib/ribbon";
import { formatFiat } from "@/lib/fiat";
import type { AssetFamily } from "@/lib/catalogue";
import { familyFace } from "./GiftBox";

// The ribbon laid flat: the same price series as a labelled chart with a tap/hover scrubber.
// Values are written straight to the DOM on pointer move (no React state per move).

type Props = {
  points: [number, number][];
  fiat: string;
  family: AssetFamily;
  /** multiply each price by this to show the gift's value instead of the unit price */
  scale?: number;
  giftIndex?: number | null;
  height?: number;
  label: string;
  animate?: boolean;
};

const fmtDate = (ts: number) => new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default function RibbonChart({ points, fiat, family, scale = 1, giftIndex = null, height = 180, label, animate = false }: Props) {
  const W = 640;
  const H = height;
  const pad = { t: 18, b: 30, l: 8, r: 8 };
  const box = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  const lineRef = useRef<SVGLineElement>(null);
  const face = familyFace(family);

  const g = useMemo(() => {
    const vals = points.map((p) => p[1] * scale);
    const pts = layout(vals.length > 1 ? vals : [1, 1], pad.l, W - pad.r, pad.t + (H - pad.t - pad.b) / 2, (H - pad.t - pad.b) / 2);
    const gi = giftIndex == null ? null : Math.max(0, Math.min(pts.length - 1, giftIndex));
    return {
      vals, pts, gi,
      before: gi != null && gi > 0 ? smoothPath(pts, 0, gi) : "",
      after: smoothPath(pts, gi ?? 0, pts.length - 1),
      minI: vals.indexOf(Math.min(...vals)),
      maxI: vals.indexOf(Math.max(...vals)),
    };
  }, [points, scale, giftIndex, H]);

  if (points.length < 2) {
    return <div className="skel" style={{ height }} aria-label="Price history is loading" />;
  }

  const move = (clientX: number) => {
    const el = box.current;
    if (!el || !tip.current || !dotRef.current || !lineRef.current) return;
    const r = el.getBoundingClientRect();
    const fx = (clientX - r.left) / r.width;
    const i = Math.max(0, Math.min(g.pts.length - 1, Math.round(((fx * W - pad.l) / (W - pad.l - pad.r)) * (g.pts.length - 1))));
    const p = g.pts[i];
    dotRef.current.setAttribute("cx", String(p.x));
    dotRef.current.setAttribute("cy", String(p.y));
    dotRef.current.style.opacity = "1";
    lineRef.current.setAttribute("x1", String(p.x));
    lineRef.current.setAttribute("x2", String(p.x));
    lineRef.current.style.opacity = "1";
    tip.current.textContent = `${fmtDate(points[i][0])}: ${formatFiat(g.vals[i], fiat)}`;
    tip.current.style.opacity = "1";
    tip.current.style.left = `${Math.max(0, Math.min(100, (p.x / W) * 100))}%`;
  };
  const leave = () => {
    if (tip.current) tip.current.style.opacity = "0";
    if (dotRef.current) dotRef.current.style.opacity = "0";
    if (lineRef.current) lineRef.current.style.opacity = "0";
  };

  const first = g.vals[g.gi ?? 0];
  const last = g.vals[g.vals.length - 1];
  return (
    <figure className="rchart" style={{ margin: 0 }}>
      <div
        ref={box}
        style={{ position: "relative", touchAction: "pan-y" }}
        onPointerMove={(e) => move(e.clientX)}
        onPointerDown={(e) => move(e.clientX)}
        onPointerLeave={leave}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label} style={{ width: "100%", height }}>
          <line x1={pad.l} x2={W - pad.r} y1={H - pad.b + 8} y2={H - pad.b + 8} stroke="var(--line)" />
          {g.before && <path d={g.before} fill="none" stroke={face} strokeOpacity=".4" strokeWidth={5} vectorEffect="non-scaling-stroke" />}
          <path
            d={g.after}
            fill="none"
            stroke={face}
            strokeWidth={6}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            className={animate ? "rchart-draw" : undefined}
            pathLength={animate ? 1 : undefined}
          />
          {g.gi != null && <circle cx={g.pts[g.gi].x} cy={g.pts[g.gi].y} r={5} fill="var(--paper)" stroke={face} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />}
          <line ref={lineRef} y1={pad.t - 6} y2={H - pad.b + 8} stroke="var(--ink-3)" strokeDasharray="3 3" style={{ opacity: 0 }} vectorEffect="non-scaling-stroke" />
          <circle ref={dotRef} r={5} fill={face} style={{ opacity: 0 }} />
        </svg>
        <div ref={tip} className="rchart-tip" aria-hidden="true" />
      </div>
      <figcaption className="rchart-legend">
        <span>
          {fmtDate(points[g.gi ?? 0][0])}
          <strong className="tabular">{formatFiat(first, fiat)}</strong>
        </span>
        <span style={{ textAlign: "right" }}>
          Today
          <strong className="tabular">{formatFiat(last, fiat)}</strong>
        </span>
      </figcaption>
    </figure>
  );
}
