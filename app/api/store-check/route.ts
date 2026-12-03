import { COL, firestoreOn, fsGet, fsSet, fsText } from "@/lib/store/fs";
import { store } from "@/lib/store";
import { ok } from "@/lib/api";

export const dynamic = "force-dynamic";

// Proof that the store behind this deployment is Firestore and that a write is read back.
export async function GET() {
  const out: Record<string, unknown> = { driver: firestoreOn() ? "firestore" : "local", collections: Object.values(COL) };
  try {
    const stamp = new Date().toISOString();
    await fsSet(COL.meta, "ping", { d: stamp });
    out.wroteReadBack = fsText((await fsGet(COL.meta, "ping")) ?? undefined, "d") === stamp;
    out.gifts = (await store.listGifts({ limit: 200 })).length;
    out.pots = (await store.listPots(200)).length;
  } catch (e) {
    out.error = (e instanceof Error ? e.message : String(e)).slice(0, 200);
  }
  return ok(out, { headers: { "cache-control": "public, s-maxage=15, stale-while-revalidate=60" } });
}
