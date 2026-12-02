"use client";
import { useEffect, useId, useMemo, useRef } from "react";
import { layout, runs } from "@/lib/ribbon";
import type { AssetFamily } from "@/lib/catalogue";

// The keepsake box. Its ribbon is the asset's real price history in the viewer's currency:
// rises show the ribbon's face, falls its underside, and the bow sits on the gift date.

const W = 360, H = 290;
const BODY = { x: 34, y: 112, w: 292, h: 150 };
const LID = { x: 22, y: 80, w: 316, h: 40 };
const BAND = 14;

export const familyFace = (f: AssetFamily) => (f === "stock" ? "var(--ribbon)" : f === "gold" ? "var(--foil)" : f === "bitcoin" ? "var(--btc)" : "var(--cash)");
export const familyUnder = (f: AssetFamily) => (f === "stock" ? "var(--ribbon-under)" : f === "gold" ? "var(--gold-under)" : f === "bitcoin" ? "var(--btc-under)" : "var(--cash-under)");

export type GiftBoxProps = {
  values: number[];
  family: AssetFamily;
  /** Index of the gift date in `values`; history before it is drawn faint. null = no gift date (shelf). */
  bowAt?: number | null;
  /** Set to true to untie. onUntied fires when the lid is off and the card can rise (~1.2 s). */
  untie?: boolean;
  onUntied?: () => void;
  label: string;
  sealed?: boolean;
  compact?: boolean;
  className?: string;
};

export default function GiftBox({ values, family, bowAt = null, untie = false, onUntied, label, sealed = false, compact = false, className }: GiftBoxProps) {
  const uid = useId().replace(/:/g, "");
  const root = useRef<SVGSVGElement>(null);
  const done = useRef(false);
  const face = familyFace(family);
  const under = familyUnder(family);

  const geo = useMemo(() => {
    const amp = H * 0.18 * 0.62;
    // A ribbon is wider than a chart line: average into ~56 buckets so the band folds, not frays.
    const src = values.length > 1 ? values : [1, 1];
    const buckets = Math.min(compact ? 22 : 30, src.length);
    const per = src.length / buckets;
    const vals = Array.from({ length: buckets }, (_, i) => {
      const a = Math.floor(i * per), b = Math.max(a + 1, Math.floor((i + 1) * per));
      let s = 0;
      for (let j = a; j < b; j++) s += src[j];
      return s / (b - a);
    });
    vals[vals.length - 1] = src[src.length - 1];
    const pts = layout(vals, BODY.x - 6, BODY.x + BODY.w + 6, BODY.y + BODY.h * 0.5, amp);
    const giftAt = bowAt == null ? null : Math.round((bowAt / Math.max(1, src.length - 1)) * (buckets - 1));
    const rs = runs(pts, 3, giftAt);
    const bi = giftAt == null ? Math.round((pts.length - 1) * 0.5) : Math.max(0, Math.min(pts.length - 1, giftAt));
    return { pts, rs, bow: pts[bi] ?? { x: W / 2, y: BODY.y + BODY.h / 2 }, bi };
  }, [values, bowAt, compact]);

  useEffect(() => {
    if (!untie || done.current || !root.current) return;
    done.current = true;
    const svg = root.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      svg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" });
      const t = setTimeout(() => onUntied?.(), 200);
      return () => clearTimeout(t);
    }
    const q = (s: string) => Array.from(svg.querySelectorAll<SVGGraphicsElement>(s));
    const ease = "cubic-bezier(.2,.7,.2,1)";
    // 0–350 ms: the bow loops shrink and rotate apart
    q("[data-loop]").forEach((el) => {
      const dir = el.dataset.loop === "l" ? -1 : 1;
      el.animate(
        [{ transform: "rotate(0deg) scale(1)", opacity: 1 }, { transform: `rotate(${dir * 55}deg) scale(.25)`, opacity: 0 }],
        { duration: 350, easing: "ease-in", fill: "forwards" },
      );
    });
    q("[data-knot]").forEach((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: 150, fill: "forwards" }));
    // 350–1250 ms: the ribbon slides off along its length, drifting right and down
    q("[data-run]").forEach((el) => {
      const path = el as unknown as SVGPathElement;
      const L = path.getTotalLength();
      const x0 = Number(el.dataset.x0) / W;
      path.style.strokeDasharray = `${L} ${L}`;
      path.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -L }], { duration: 620, delay: 350 + x0 * 280, easing: ease, fill: "forwards" });
    });
    q("[data-band]").forEach((el) =>
      el.animate([{ transform: "translate(0,0)", opacity: 1 }, { transform: "translate(26px,22px)", opacity: 0 }], { duration: 900, delay: 350, easing: ease, fill: "forwards" }),
    );
    q("[data-vband]").forEach((el) =>
      el.animate([{ transform: "scaleY(1)", opacity: 1 }, { transform: "scaleY(0)", opacity: 0.2 }], { duration: 520, delay: 380, easing: ease, fill: "forwards" }),
    );
    // 900–1400 ms: the lid lifts
    q("[data-lid]").forEach((el) =>
      el.animate([{ transform: "translate(0,0) rotate(0deg)" }, { transform: "translate(-6px,-24px) rotate(-4deg)" }], { duration: 500, delay: 900, easing: ease, fill: "forwards" }),
    );
    const t = setTimeout(() => onUntied?.(), 1200);
    return () => clearTimeout(t);
  }, [untie, onUntied]);

  const bow = geo.bow;
  const faint = bowAt != null;
  return (
    <svg
      ref={root}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={label}
      className={className}
      style={{ width: "100%", height: "auto", overflow: "visible", maxWidth: compact ? 260 : 460 }}
    >
      <defs>
        <linearGradient id={`b${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--velvet-hi)" />
          <stop offset=".22" stopColor="var(--velvet)" />
          <stop offset="1" stopColor="var(--velvet-2)" />
        </linearGradient>
        <linearGradient id={`l${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--velvet-hi)" />
          <stop offset="1" stopColor="var(--velvet)" />
        </linearGradient>
        <clipPath id={`c${uid}`}>
          <rect x={BODY.x - 6} y={BODY.y - 40} width={BODY.w + 12} height={BODY.h + 80} />
        </clipPath>
      </defs>

      {/* the table shadow */}
      <ellipse cx={W / 2} cy={BODY.y + BODY.h + 10} rx={BODY.w * 0.56} ry={10} fill="var(--velvet-2)" opacity=".16" />

      {/* box body */}
      <rect x={BODY.x} y={BODY.y} width={BODY.w} height={BODY.h} rx={3} fill={`url(#b${uid})`} />
      <rect x={BODY.x} y={BODY.y} width={BODY.w} height={8} fill="#000" opacity=".18" />
      <rect x={BODY.x} y={BODY.y} width={BODY.w} height={BODY.h} rx={3} fill="none" stroke="#fff" strokeOpacity=".08" />

      {/* vertical band (plain grosgrain) */}
      <g data-vband style={{ transformBox: "fill-box", transformOrigin: "50% 0%" }}>
        <rect x={W / 2 - 10} y={BODY.y} width={20} height={BODY.h} fill={face} opacity=".92" />
        <rect x={W / 2 - 10} y={BODY.y} width={20} height={BODY.h} fill="none" stroke="#000" strokeOpacity=".06" strokeWidth={18} strokeDasharray="0.6 1.6" />
        <rect x={W / 2 - 10} y={BODY.y} width={1.4} height={BODY.h} fill="#fff" opacity=".25" />
      </g>

      {/* the price ribbon */}
      <g data-band clipPath={`url(#c${uid})`}>
        {geo.rs.map((r, i) => {
          const before = faint && r.to <= geo.bi;
          return (
            <g key={i} opacity={before ? 0.45 : 1}>
              <path data-run data-x0={r.x0} d={r.d} fill="none" stroke={under} strokeWidth={BAND} strokeLinecap="butt" strokeLinejoin="round" />
              <path data-run data-x0={r.x0} d={r.d} fill="none" stroke={r.face ? face : under} strokeWidth={BAND - 3} strokeLinecap="butt" strokeLinejoin="round" />
              <path d={r.d} fill="none" stroke="#000" strokeOpacity=".06" strokeWidth={BAND - 4} strokeDasharray="0.6 1.6" data-run data-x0={r.x0} />
            </g>
          );
        })}
        {/* the twist where the ribbon turns over: a narrow pinch */}
        {geo.rs.slice(1).map((r, i) => {
          const p = geo.pts[r.from];
          return (
            <path
              key={`t${i}`}
              d={`M${p.x - 3} ${p.y - BAND / 2} L${p.x + 3} ${p.y - BAND / 2} L${p.x + 1} ${p.y} L${p.x + 3} ${p.y + BAND / 2} L${p.x - 3} ${p.y + BAND / 2} L${p.x - 1} ${p.y} Z`}
              fill={under}
              opacity={faint && r.from <= geo.bi ? 0.45 : 1}
            />
          );
        })}
      </g>

      {/* lid */}
      <g data-lid style={{ transformBox: "fill-box", transformOrigin: "20% 100%" }}>
        <rect x={LID.x} y={LID.y} width={LID.w} height={LID.h} rx={4} fill={`url(#l${uid})`} />
        <rect x={LID.x} y={LID.y + LID.h - 5} width={LID.w} height={5} fill="#000" opacity=".2" />
        <rect x={W / 2 - 10} y={LID.y} width={20} height={LID.h} fill={face} />
        <rect x={W / 2 - 10} y={LID.y} width={20} height={LID.h} fill="none" stroke="#000" strokeOpacity=".06" strokeWidth={18} strokeDasharray="0.6 1.6" />
        <rect x={LID.x} y={LID.y} width={LID.w} height={1.5} fill="#fff" opacity=".18" />
        {sealed && (
          <g transform={`translate(${W / 2 + 44} ${LID.y + LID.h / 2})`}>
            <circle r={15} fill="var(--foil)" />
            <circle r={11} fill="none" stroke="var(--card)" strokeOpacity=".7" strokeWidth={1} strokeDasharray="2 2" />
            <path d="M-5 -1 h10 v7 h-10z M-3 -1 v-3 a3 3 0 0 1 6 0 v3" fill="none" stroke="var(--card)" strokeWidth={1.6} />
          </g>
        )}
      </g>

      {/* the bow, tied on the gift date */}
      <g transform={`translate(${Math.min(Math.max(bow.x, BODY.x + 30), BODY.x + BODY.w - 30)} ${bow.y})`}>
        <path data-knot d="M-2 4 C -8 18, -12 26, -16 34 L -8 33 L -4 40 C -1 28, 0 16, 1 6 Z" fill={under} />
        <path data-knot d="M2 4 C 8 18, 12 26, 18 32 L 10 32 L 7 39 C 3 27, 1 16, -1 6 Z" fill={face} />
        <path data-loop="l" style={{ transformBox: "fill-box", transformOrigin: "100% 50%" }} d="M-2 0 C -14 -18, -36 -20, -36 -6 C -36 8, -14 8, -2 2 Z" fill={face} stroke={under} strokeWidth={1.5} />
        <path data-loop="r" style={{ transformBox: "fill-box", transformOrigin: "0% 50%" }} d="M2 0 C 14 -18, 36 -20, 36 -6 C 36 8, 14 8, 2 2 Z" fill={face} stroke={under} strokeWidth={1.5} />
        <path data-loop="l" style={{ transformBox: "fill-box", transformOrigin: "100% 50%" }} d="M-6 -1 C -16 -10, -26 -10, -28 -5" fill="none" stroke={under} strokeOpacity=".55" strokeWidth={1.4} />
        <path data-loop="r" style={{ transformBox: "fill-box", transformOrigin: "0% 50%" }} d="M6 -1 C 16 -10, 26 -10, 28 -5" fill="none" stroke={under} strokeOpacity=".55" strokeWidth={1.4} />
        <rect data-knot x={-7} y={-7} width={14} height={13} rx={4} fill={face} stroke={under} strokeWidth={1.5} />
      </g>
    </svg>
  );
}
