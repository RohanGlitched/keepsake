"use client";
// The Keepsake pass: a glossy card whose engraved line is the real price history in the viewer's
// currency. It opens once: the line engraves, the amount counts up, the gain chip lands.
// Reduced motion shows the opened state at once.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { formatFiat, formatPct } from "@/lib/fiat";

export type PassAsset = "sp" | "gold" | "btc" | "nv" | "cash";
export const ASSET_META: Record<PassAsset, { name: string; fin: string }> = {
  sp: { name: "S&P 500", fin: "f-sp" },
  gold: { name: "Gold", fin: "f-gold" },
  btc: { name: "Bitcoin", fin: "f-btc" },
  nv: { name: "NVIDIA", fin: "f-nv" },
  cash: { name: "Dollars", fin: "f-cash" },
};
/** Map a catalogue basket id to a pass finish. */
export const assetForBasket = (id: string): PassAsset =>
  id === "sp500" ? "sp" : id === "gold" ? "gold" : id === "bitcoin" ? "btc" : id === "nvidia" ? "nv" : id === "dollars" || id === "euros" ? "cash" : "sp";

export type PassProps = {
  asset: PassAsset;
  /** Price series since the gift day, in the viewer's currency (any length >= 2). */
  values: number[];
  /** Matching timestamps in ms (for the touch tooltip). */
  times?: number[];
  fiat: string;
  /** Worth of the gift on the first day, in `fiat`. The pass shows given * last / first. */
  given: number;
  name?: string;
  forLine?: string;
  /** Controlled state. "sealed" shows the lock and hides the amount; switching to "opened" plays the opening. */
  state?: "sealed" | "opened";
  /** Start sealed and open once, when the pass scrolls into view. */
  autoplay?: boolean;
  delay?: number;
  /** Increase to replay the sealed-to-opened sequence. */
  replayKey?: number;
  pill?: string;
  sealedNote?: [string, string?];
  scrub?: boolean;
  strip?: boolean;
  /** Larger numerals (the recipient's gift page). */
  big?: boolean;
  /** Show this text in the chip instead of the percentage. */
  chip?: string;
  /** Show a fixed amount (already formatted) instead of computing it. */
  amountText?: string;
  className?: string;
  label?: string;
  onOpened?: () => void;
};

// The line sits inside the card padding (24 units each side) and ends 14 units higher than before, so the caption below never touches it.
const VW = 400, VH = 252.2, X0 = 24, X1 = 366, Y0 = 62, Y1 = 138;

function geom(vals: number[]) {
  const n = vals.length, k = Math.min(84, n);
  const sm = vals.map((_, idx) => {
    let a = 0, c = 0;
    for (let j = -3; j <= 3; j++) { const q = idx + j; if (q >= 0 && q < n) { a += vals[q]; c++; } }
    return a / c;
  });
  sm[0] = vals[0]; sm[n - 1] = vals[n - 1];
  const mn = Math.min(...sm), mx = Math.max(...sm), sp = mx - mn || 1;
  const P = (idx: number) => ({ x: X0 + ((X1 - X0) * idx) / (n - 1), y: Y1 - ((Y1 - Y0) * (sm[idx] - mn)) / sp });
  const pts = [] as { x: number; y: number }[];
  for (let i = 0; i < k; i++) pts.push(P(Math.round((i * (n - 1)) / (k - 1))));
  let d = `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  const t = 0.17;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    d += `C${(p1.x + (p2.x - p0.x) * t).toFixed(1)} ${(p1.y + (p2.y - p0.y) * t).toFixed(1)} ${(p2.x - (p3.x - p1.x) * t).toFixed(1)} ${(p2.y - (p3.y - p1.y) * t).toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return { d, start: pts[0], end: pts[pts.length - 1], P, n };
}

const Lock = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="2" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg>
);
const Tick = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.5" /></svg>
);
export const MarkGlyph = () => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.5 11.5c2.2 0 2.2-6 4.4-6s2.2 4 4.4 4 2.2-6 4.2-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
);

const reducedMotion = () => {
  try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
};

export default function Pass(p: PassProps) {
  const { asset, values, times, fiat, given, state = "opened", autoplay = false, delay = 450, scrub = true, strip = false } = p;
  const meta = ASSET_META[asset];
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const rootRef = useRef<HTMLDivElement>(null);
  const drawRef = useRef<SVGPathElement>(null);
  const endRef = useRef<SVGGElement>(null);
  const haloRef = useRef<SVGCircleElement>(null);
  const sheenRef = useRef<HTMLDivElement>(null);
  const sideRef = useRef<HTMLDivElement>(null);
  const anims = useRef<Animation[]>([]);
  const raf = useRef(0);
  const timers = useRef<number[]>([]);
  const onOpened = useRef(p.onOpened);
  onOpened.current = p.onOpened;

  const startOpen = state === "opened" && !autoplay;
  const [phase, setPhase] = useState<"sealed" | "opening" | "opened">(startOpen ? "opened" : "sealed");
  const [amt, setAmt] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  const g = useMemo(() => geom(values.length > 1 ? values : [1, 1]), [values]);
  const first = values[0] || 1, last = values[values.length - 1] || 1;
  const finalAmt = given * (last / first);
  const pct = (last / first - 1) * 100;
  const finalText = p.amountText ?? formatFiat(finalAmt, fiat);
  const scale = Math.min(1, (p.big ? 7.2 : 9) / Math.max(1, finalText.length));
  const sym = formatFiat(0, fiat).replace(/[\d.,\s]/g, "");
  const cancel = useCallback(() => {
    cancelAnimationFrame(raf.current);
    timers.current.forEach(clearTimeout); timers.current = [];
    anims.current.forEach((a) => a.cancel()); anims.current = [];
  }, []);

  const open = useCallback(() => {
    cancel();
    if (reducedMotion()) { setAmt(null); setPhase("opened"); onOpened.current?.(); return; }
    const path = drawRef.current, dot = endRef.current;
    setPhase("opening");
    setAmt(0);
    const dur = 1050;
    if (path) {
      const a = path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: dur, easing: "cubic-bezier(.35,.55,.25,1)", fill: "forwards" });
      anims.current.push(a);
    }
    if (sheenRef.current) anims.current.push(sheenRef.current.animate([{ transform: "translateX(-130%)" }, { transform: "translateX(130%)" }], { duration: 1250, delay: 120, easing: "ease-in-out" }));
    const L = path?.getTotalLength?.() ?? 600;
    const t0 = performance.now();
    const ride = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      if (path && dot) { const pt = path.getPointAtLength(L * k); dot.setAttribute("transform", `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`); }
      if (k < 1) raf.current = requestAnimationFrame(ride);
    };
    raf.current = requestAnimationFrame(ride);
    timers.current.push(window.setTimeout(() => {
      if (haloRef.current) anims.current.push(haloRef.current.animate([{ r: 9, opacity: 0.5 }, { r: 22, opacity: 0 }], { duration: 520, easing: "ease-out" }));
      if (sideRef.current) anims.current.push(sideRef.current.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: "ease-out" }));
      const c0 = performance.now(), cd = 650;
      const count = (t: number) => {
        const k = Math.min(1, (t - c0) / cd), e = 1 - Math.pow(1 - k, 3);
        setAmt(finalAmt * e);
        if (k < 1) raf.current = requestAnimationFrame(count);
        else { setAmt(null); setPhase("opened"); onOpened.current?.(); }
      };
      raf.current = requestAnimationFrame(count);
    }, dur - 80));
  }, [cancel, finalAmt]);

  const seal = useCallback(() => {
    cancel(); setAmt(null); setPhase("sealed");
    if (endRef.current) endRef.current.setAttribute("transform", `translate(${g.end.x.toFixed(1)} ${g.end.y.toFixed(1)})`);
  }, [cancel, g]);

  // Controlled state changes.
  const prevState = useRef(state);
  useEffect(() => {
    if (prevState.current === state) return;
    prevState.current = state;
    if (state === "opened") open(); else seal();
  }, [state, open, seal]);

  // Replays.
  const prevKey = useRef(p.replayKey);
  useEffect(() => {
    if (p.replayKey === prevKey.current) return;
    prevKey.current = p.replayKey;
    seal();
    timers.current.push(window.setTimeout(open, 80));
  }, [p.replayKey, open, seal]);

  // Autoplay once, when visible.
  useEffect(() => {
    if (!autoplay) return;
    const el = rootRef.current;
    if (!el) return;
    let done = false;
    const go = () => { if (done) return; done = true; timers.current.push(window.setTimeout(open, reducedMotion() ? 0 : delay)); };
    const io = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io?.disconnect(); (document.fonts?.ready ?? Promise.resolve()).then(go); } }, { threshold: 0.4 }) : null;
    if (io) io.observe(el); else go();
    const fallback = window.setTimeout(() => { if (!io) go(); }, 1500);
    return () => { io?.disconnect(); clearTimeout(fallback); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoplay]);
  useEffect(() => cancel, [cancel]);

  // Scrubbing the engraved line.
  const move = (e: React.PointerEvent) => {
    if (!scrub || phase !== "opened" || !rootRef.current) return;
    const r = rootRef.current.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * VW;
    const i = Math.max(0, Math.min(g.n - 1, Math.round(((x - X0) / (X1 - X0)) * (g.n - 1))));
    setHover(i);
  };
  const hp = hover != null ? g.P(hover) : null;
  const money = (v: number) => formatFiat(v, fiat);
  // The count-up uses the final number format from its first frame, so the digits do not change style on the last one.
  const countMoney = (v: number) => (finalAmt >= 1000 ? formatFiat(Math.round(v), fiat, { whole: true }) : money(v));
  const opened = phase !== "sealed";
  const shownAmt = amt != null ? amt : finalAmt;
  const hoverVal = hover != null ? given * (values[hover] / first) : 0;
  const date = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const today = new Date();
  const sealNote = p.sealedNote ?? ["Opens today", today.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })];
  const aria = p.label ?? (phase === "sealed" ? `${meta.name} gift, sealed.` : `${meta.name} gift worth ${p.amountText ?? money(finalAmt)}, ${formatPct(pct)} since it was given.`);

  return (
    <div
      ref={rootRef}
      className={`pass ${meta.fin}${strip ? " is-strip" : ""}${p.big ? " is-big" : ""}${p.className ? " " + p.className : ""}`}
      role="img"
      aria-label={p.label === "" ? undefined : aria}
      aria-hidden={p.label === "" ? true : undefined}
      onPointerMove={move}
      onPointerDown={move}
      onPointerLeave={() => setHover(null)}
      onPointerCancel={() => setHover(null)}
      style={{ touchAction: "pan-y", ["--s" as string]: String(scale) }}
    >
      <svg className="guil" viewBox="0 0 400 252" preserveAspectRatio="none" aria-hidden="true">
        <defs><pattern id={`gp${uid}`} width="400" height="14" patternUnits="userSpaceOnUse"><path d="M0 7C50 -3 100 17 150 7S250 -3 300 7 350 17 400 7" fill="none" stroke="#fff" strokeWidth=".7" /></pattern></defs>
        <rect width="400" height="252" fill={`url(#gp${uid})`} />
      </svg>
      <svg className="ln" viewBox={`0 0 400 ${VH}`} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={`a${uid}`} gradientUnits="userSpaceOnUse" x1="0" y1="66" x2="0" y2="190"><stop offset="0" stopColor="var(--ln-hi)" stopOpacity=".22" /><stop offset="1" stopColor="var(--ln-hi)" stopOpacity="0" /></linearGradient>
          <linearGradient id={`h${uid}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="400" y2="0"><stop offset="0" stopColor="#fff" /><stop offset=".78" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
          <mask id={`m${uid}`}><rect width="400" height="260" fill={`url(#h${uid})`} /></mask>
        </defs>
        {opened && <path d={`${g.d}L${g.end.x.toFixed(1)} 210L${g.start.x.toFixed(1)} 210Z`} mask={`url(#m${uid})`} fill={`url(#a${uid})`} style={{ opacity: phase === "opened" ? 1 : 0.6 }} />}
        <line x1="0" x2={VW} y1={g.start.y.toFixed(1)} y2={g.start.y.toFixed(1)} stroke="var(--ln-hi)" strokeOpacity=".5" strokeDasharray="2 4" strokeWidth="1" />
        <path d={g.d} fill="none" stroke="var(--ln-lo)" strokeOpacity=".38" strokeWidth="3.4" strokeLinecap="round" transform="translate(0 1.6)" />
        <path d={g.d} fill="none" stroke="var(--ln-hi)" strokeOpacity=".38" strokeWidth="1.8" strokeLinecap="round" />
        <path ref={drawRef} d={g.d} pathLength={1} fill="none" stroke="var(--ln-hi)" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="1 1" style={{ strokeDashoffset: phase === "opened" ? 0 : 1 }} />
        {hp && (
          <g>
            <line x1={hp.x} x2={hp.x} y1={hp.y + 6} y2={VH - 20} stroke="var(--ln-hi)" strokeOpacity=".6" strokeWidth="1" />
            <circle cx={hp.x} cy={hp.y} r="4.2" fill="var(--ln-hi)" />
          </g>
        )}
        <g ref={endRef} transform={`translate(${g.end.x.toFixed(1)} ${g.end.y.toFixed(1)})`} style={{ opacity: hp ? 0 : 1 }}>
          <circle ref={haloRef} r="9" fill="var(--ln-hi)" opacity=".22" />
          <circle r="4.4" fill="var(--ln-hi)" />
        </g>
      </svg>
      <div className="sheen" ref={sheenRef} />
      <div className="pass-top">
        <span className="pass-brand"><i><MarkGlyph /></i>{p.name ?? meta.name}</span>
        <span className="pill">
          {phase === "sealed" ? <><Lock />Sealed</> : phase === "opening" ? <><Lock />Opening</> : <><Tick />{p.pill ?? "Opened"}</>}
        </span>
      </div>
      <div className="pass-bot">
        <div>
          <div className="pass-for">{p.forLine ?? ""}</div>
          <div className="pass-amt">
            {phase === "sealed" ? <>{sym}{fiat.length === 3 && sym.length > 1 ? " " : ""}<span className="dots">••••</span></> : p.amountText && amt == null ? p.amountText : amt != null ? countMoney(shownAmt) : money(shownAmt)}
          </div>
        </div>
        <div className="pass-side" ref={sideRef}>
          {phase === "sealed" ? <>{sealNote[0]}{sealNote[1] && <small>{sealNote[1]}</small>}</> : phase === "opening" && amt != null && amt < finalAmt * 0.2 ? null : <span className="delta">{p.chip ?? formatPct(pct)}</span>}
        </div>
      </div>
      <div className="tip" style={hp ? { opacity: 1, left: `${Math.max(14, Math.min(86, (hp.x / VW) * 100))}%`, top: `${(hp.y / VH) * 100 - 6}%` } : undefined}>
        {hover != null && <>{times?.[hover] ? date(times[hover]) : `Day ${hover + 1}`}<small>{money(hoverVal)}</small></>}
      </div>
    </div>
  );
}
