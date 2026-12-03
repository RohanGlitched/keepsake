import { ImageResponse } from "next/og";
import { store } from "@/lib/store";
import { basketById } from "@/lib/catalogue";
import { potNow, usd0 } from "@/lib/actions-server";
import { readGift } from "@/lib/solana/relayer";
import { isB58 } from "@/lib/api";

export const dynamic = "force-dynamic";
const S = 1200;
const INK = "#14171f", MUTE = "#5c6472", LINE = "#e3e6ec", BG = "#f7f8fa", ACC = "#2f5bff";

// Icons for the Blink cards: 1200x1200 PNG (Actions icons are shown square). /api/actions/og/pot/<slug>.png[?view=wall], /api/actions/og/gift/<address>.png
export async function GET(req: Request, ctx: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id: raw } = await ctx.params;
  const id = raw.replace(/\.png$/, "");
  const wall = new URL(req.url).searchParams.get("view") === "wall";
  let head = "Keepsake", title = "A gift by link", big = "", sub = "", pct: number | null = null, rows: string[] = [];

  if (kind === "pot" && /^[a-z0-9-]{1,60}$/.test(id)) {
    const pot = await store.getPot(id);
    if (pot) {
      const n = await potNow(pot, "usd");
      const b = basketById(pot.basket)!;
      head = pot.occasion === "wedding" ? "Wedding pot" : "Group pot";
      title = pot.names;
      big = usd0(n.usd);
      sub = `of ${b.short}, from ${n.guests} ${n.guests === 1 ? "guest" : "guests"}${n.goalUsd ? `, goal ${usd0(n.goalUsd)}` : ""}`;
      pct = n.pct;
      if (wall) rows = pot.chips.slice().reverse().slice(0, 5).map((c) => `${c.name}   ${usd0(c.usd)}`);
    }
  } else if (kind === "gift" && isB58(id)) {
    const meta = await store.getGift(id);
    if (meta) {
      const b = basketById(meta.basket)!;
      const chain = await readGift(id);
      head = "Sealed gift";
      title = b.plain;
      big = chain?.account ? "Sealed" : "Opened";
      const ts = chain?.account?.unlockTs || meta.unlockTs;
      sub = ts && ts * 1000 > Date.now() ? `until ${new Date(ts * 1000).toISOString().slice(0, 10)}` : `a slice of ${b.short}`;
    }
  }

  return new ImageResponse(
    (
      <div style={{ width: S, height: S, display: "flex", flexDirection: "column", justifyContent: "space-between", background: BG, padding: 80, fontFamily: "sans-serif", color: INK }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 34, color: MUTE }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <div style={{ width: 22, height: 22, borderRadius: 11, background: ACC, marginRight: 16 }} />
            <span style={{ color: INK, fontWeight: 700 }}>Keepsake</span>
          </div>
          <span>{head}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.1, marginBottom: 36, maxWidth: 1000 }}>{title.slice(0, 60)}</div>
          <div style={{ fontSize: 190, fontWeight: 700, lineHeight: 1, letterSpacing: -4 }}>{big}</div>
          <div style={{ fontSize: 40, color: MUTE, marginTop: 20 }}>{sub}</div>
          {pct != null && (
            <div style={{ display: "flex", width: 1040, height: 26, borderRadius: 13, background: LINE, marginTop: 44 }}>
              <div style={{ width: `${Math.max(2, pct)}%`, height: 26, borderRadius: 13, background: ACC }} />
            </div>
          )}
          {rows.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", marginTop: 36, fontSize: 38 }}>
              {rows.map((r, i) => <div key={i} style={{ display: "flex", padding: "10px 0", borderTop: `2px solid ${LINE}` }}>{r}</div>)}
            </div>
          )}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 30, color: MUTE }}>
          <span>Practice mode on Solana devnet</span>
          <span>keepsake-seven-nu.vercel.app</span>
        </div>
      </div>
    ),
    { width: S, height: S, headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": wall ? "no-store" : "public, max-age=30, s-maxage=30, stale-while-revalidate=120" } },
  );
}
