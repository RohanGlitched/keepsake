// Share cards (1200x630) in the wallet-pass design. Used by /api/og and the root opengraph image.
import { readFile } from "node:fs/promises";
import nodePath from "node:path";
import { ImageResponse } from "next/og";

const FIN: Record<string, [string, string]> = {
  sp: ["#16256b", "#5f82ff"], nv: ["#0b5f42", "#2fb985"], gold: ["#8a6118", "#e9c96a"], btc: ["#c9500a", "#ffb04a"], brand: ["#16256b", "#5f82ff"],
};

function path(vals: number[], w: number, h: number) {
  const mn = Math.min(...vals), mx = Math.max(...vals), sp = mx - mn || 1;
  return vals.map((v, i) => `${i ? "L" : "M"}${((w * i) / (vals.length - 1)).toFixed(1)} ${(h - ((v - mn) / sp) * h).toFixed(1)}`).join(" ");
}

export type CardOpts = { fin?: string; eyebrow: string; title: string; big?: string; sub?: string; line?: number[]; foot?: string };

// Noto Sans (SIL Open Font License), latin and latin-ext, so the rupee, naira, pound and euro signs all draw.
const load = (f: string) => readFile(nodePath.join(process.cwd(), "lib", "fonts", f)).then((b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
let fonts: Promise<{ name: string; data: ArrayBuffer; weight: 500 | 700; style: "normal" }[]> | null = null;
function getFonts() {
  fonts ??= Promise.all([
    load("noto-sans-latin-500-normal.woff"), load("noto-sans-latin-ext-500-normal.woff"),
    load("noto-sans-latin-700-normal.woff"), load("noto-sans-latin-ext-700-normal.woff"),
  ]).then(([a, b, c, d]) => [
    { name: "Noto Sans", data: a, weight: 500 as const, style: "normal" as const },
    { name: "Noto Sans Ext", data: b, weight: 500 as const, style: "normal" as const },
    { name: "Noto Sans", data: c, weight: 700 as const, style: "normal" as const },
    { name: "Noto Sans Ext", data: d, weight: 700 as const, style: "normal" as const },
  ]);
  return fonts;
}

export async function ogCard(o: CardOpts) {
  const fontList = await getFonts();
  const [a, b] = FIN[o.fin ?? "brand"] ?? FIN.brand;
  const pts = o.line && o.line.length > 3 ? (o.line.length > 120 ? o.line.filter((_, i) => i % Math.ceil(o.line!.length / 120) === 0) : o.line) : null;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#f3f4f8", padding: 56, fontFamily: "Noto Sans, Noto Sans Ext" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", borderRadius: 44, padding: 52, color: "#fff", backgroundImage: `linear-gradient(135deg, ${a}, ${b})`, position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 30, fontWeight: 700 }}>
            <div style={{ width: 48, height: 48, borderRadius: 14, background: "rgba(255,255,255,0.22)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M4 16l5-6 4 4 7-8" /></svg>
            </div>
            <span>Keepsake</span>
            <span style={{ marginLeft: 16, opacity: 0.8, fontWeight: 500, fontSize: 26 }}>{o.eyebrow}</span>
          </div>
          {pts && (
            <svg width="520" height="120" viewBox="0 0 520 120" style={{ position: "absolute", right: 52, top: 52, opacity: 0.55 }}>
              <path d={path(pts, 520, 110)} stroke="rgba(255,255,255,0.9)" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontSize: o.big ? 38 : 66, fontWeight: 700, lineHeight: 1.1, opacity: o.big ? 0.92 : 1, maxWidth: 980 }}>{o.title}</div>
            {o.big && <div style={{ fontSize: 124, fontWeight: 700, lineHeight: 1, letterSpacing: -3 }}>{o.big}</div>}
            {o.sub && <div style={{ fontSize: 30, opacity: 0.92, maxWidth: 1000 }}>{o.sub}</div>}
            {o.foot && <div style={{ fontSize: 22, opacity: 0.75, marginTop: 6 }}>{o.foot}</div>}
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts: fontList },
  );
}
