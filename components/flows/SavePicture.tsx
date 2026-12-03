"use client";
// "Save as picture": draws the opened pass (price line, amount, sender) to a 1080 x 1350 PNG and downloads it.
import { useState } from "react";

const FIN: Record<string, [string, string, string]> = {
  sp: ["#16256b", "#2a47c9", "#6e90ff"],
  gold: ["#7a561a", "#c49a3c", "#f3dc93"],
  btc: ["#8a3d00", "#e07a1a", "#ffc17a"],
  nv: ["#0b5a40", "#1fa879", "#8debc0"],
  cash: ["#0e5f6c", "#1fa3b5", "#8be0ec"],
};

export default function SavePicture(p: { asset: string; title: string; forLine: string; amount: string; change: string; values: number[]; note?: string | null; practice: boolean; className?: string }) {
  const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true);
    try {
      await document.fonts?.ready;
      const W = 1080, H = 1350;
      const c = document.createElement("canvas");
      c.width = W; c.height = H;
      const g = c.getContext("2d")!;
      const [a, b, d] = FIN[p.asset] ?? FIN.sp;
      const grad = g.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, a); grad.addColorStop(0.55, b); grad.addColorStop(1, d);
      g.fillStyle = grad; g.fillRect(0, 0, W, H);
      const glow = g.createRadialGradient(W * 0.15, -80, 40, W * 0.15, -80, 900);
      glow.addColorStop(0, "rgba(255,255,255,.34)"); glow.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = glow; g.fillRect(0, 0, W, H);
      const font = (w: number, s: number) => `${w} ${s}px Figtree, system-ui, -apple-system, Segoe UI, sans-serif`;
      g.fillStyle = "#fff"; g.textBaseline = "alphabetic";
      g.font = font(650, 54); g.fillText(p.title, 84, 150);
      g.font = font(500, 40); g.globalAlpha = 0.9; g.fillText(p.forLine, 84, 214); g.globalAlpha = 1;
      // price line
      const v = p.values.length > 1 ? p.values : [1, 1];
      const mn = Math.min(...v), mx = Math.max(...v), sp = mx - mn || 1;
      const X0 = 40, X1 = W - 40, Y0 = 430, Y1 = 800;
      const pts = v.map((val, i) => [X0 + ((X1 - X0) * i) / (v.length - 1), Y1 - ((Y1 - Y0) * (val - mn)) / sp] as const);
      g.lineJoin = "round"; g.lineCap = "round";
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.strokeStyle = "rgba(0,0,0,.22)"; g.lineWidth = 16; g.save(); g.translate(0, 8); g.stroke(); g.restore();
      g.strokeStyle = "#fff"; g.lineWidth = 9; g.stroke();
      const last = pts[pts.length - 1];
      g.beginPath(); g.arc(last[0], last[1], 17, 0, Math.PI * 2); g.fillStyle = "#fff"; g.fill();
      g.beginPath(); g.arc(last[0], last[1], 34, 0, Math.PI * 2); g.fillStyle = "rgba(255,255,255,.25)"; g.fill();
      // amount
      g.fillStyle = "#fff";
      let size = 190; g.font = font(700, size);
      while (g.measureText(p.amount).width > W - 168 && size > 80) { size -= 8; g.font = font(700, size); }
      g.fillText(p.amount, 84, 1000);
      g.font = font(650, 50);
      const chip = p.change;
      if (chip) {
        const w = g.measureText(chip).width + 56;
        g.fillStyle = "rgba(255,255,255,.22)";
        g.beginPath(); g.roundRect(84, 1040, w, 84, 42); g.fill();
        g.fillStyle = "#fff"; g.fillText(chip, 112, 1099);
      }
      if (p.note) {
        g.font = font(500, 38); g.globalAlpha = 0.95;
        const words = p.note.split(" "); let line = ""; let y = 1190;
        for (const wd of words) { const t = line ? line + " " + wd : wd; if (g.measureText(t).width > W - 168 && line) { g.fillText(line, 84, y); y += 50; line = wd; if (y > 1230) break; } else line = t; }
        if (y <= 1230) g.fillText(line, 84, y);
        g.globalAlpha = 1;
      }
      g.font = font(500, 28); g.globalAlpha = 0.85;
      g.fillText(`Price data provided by Coingecko${p.practice ? "  ·  Practice gift on Solana devnet" : ""}  ·  Keepsake`, 84, H - 52);
      const blob: Blob | null = await new Promise((res) => c.toBlob(res, "image/png"));
      if (blob) {
        const url = URL.createObjectURL(blob);
        const el = document.createElement("a");
        el.href = url; el.download = "keepsake-gift.png"; document.body.appendChild(el); el.click(); el.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
    } finally { setBusy(false); }
  };
  return <button className={p.className ?? "btn btn-quiet"} onClick={make} aria-disabled={busy}>{busy ? "Making the picture…" : "Save as picture"}</button>;
}
