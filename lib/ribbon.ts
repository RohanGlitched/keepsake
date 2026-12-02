// Geometry for the ribbon made of the price (SPEC 9.5). Pure functions, used on server and client.

export type Pt = { x: number; y: number };
export type Run = { d: string; face: boolean; from: number; to: number; x0: number; x1: number };

/** Map a price series onto a band across [x0, x1], centred on cy, swinging at most ±amp. */
export function layout(values: number[], x0: number, x1: number, cy: number, amp: number): Pt[] {
  const n = values.length;
  if (n === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const mid = (min + max) / 2;
  const half = (max - min) / 2 || 1;
  return values.map((v, i) => ({ x: x0 + ((x1 - x0) * i) / Math.max(1, n - 1), y: cy - ((v - mid) / half) * amp }));
}

/** Catmull-Rom → cubic Bézier for points [a, b] (inclusive). */
export function smoothPath(p: Pt[], a = 0, b = p.length - 1, move = true): string {
  if (b <= a) return "";
  let d = move ? `M${p[a].x.toFixed(2)} ${p[a].y.toFixed(2)}` : "";
  for (let i = a; i < b; i++) {
    const p0 = p[Math.max(0, i - 1)];
    const p1 = p[i];
    const p2 = p[i + 1];
    const p3 = p[Math.min(p.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += `C${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

/** Split the band where the (smoothed) slope changes sign: each run shows the ribbon's face or
 * its underside, so rises and falls read like real folds. Short wiggles merge into their neighbour. */
export function runs(p: Pt[], minLen = 7, forceCut: number | null = null): Run[] {
  const n = p.length;
  if (n < 3) return n === 2 ? [{ d: smoothPath(p), face: true, from: 0, to: 1, x0: p[0].x, x1: p[1].x }] : [];
  const k = 4;
  const sm = p.map((_, i) => {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) { s += p[j].y; c++; }
    return s / c;
  });
  const sign = (i: number) => (sm[Math.min(n - 1, i + 1)] - sm[i] <= 0 ? 1 : -1); // y down = price up
  const cuts: number[] = [0];
  let cur = sign(0);
  for (let i = 1; i < n - 1; i++) {
    const s = sign(i);
    if (s !== cur && i - cuts[cuts.length - 1] >= minLen && n - 1 - i >= minLen) { cuts.push(i); cur = s; }
  }
  cuts.push(n - 1);
  if (forceCut != null && forceCut > 0 && forceCut < n - 1 && !cuts.includes(forceCut)) {
    cuts.push(forceCut);
    cuts.sort((a, b) => a - b);
  }
  const out: Run[] = [];
  for (let r = 0; r < cuts.length - 1; r++) {
    const a = cuts[r], b = cuts[r + 1];
    out.push({ d: smoothPath(p, a, b), face: sign(a + 1) === 1, from: a, to: b, x0: p[a].x, x1: p[b].x });
  }
  return out;
}

/** Flat chart path + area for the opened state. */
export function chartPaths(values: number[], w: number, h: number, pad = { t: 16, r: 12, b: 22, l: 12 }) {
  const pts = layout(values, pad.l, w - pad.r, pad.t + (h - pad.t - pad.b) / 2, (h - pad.t - pad.b) / 2);
  const line = smoothPath(pts);
  return { pts, line };
}
