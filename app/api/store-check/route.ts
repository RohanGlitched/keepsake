import { COL, firestoreOn, fsGet, fsSet, fsText } from "@/lib/store/fs";
import { store } from "@/lib/store";
import { fail, ok } from "@/lib/api";
import { timingSafeEqual } from "node:crypto";

export const dynamic = "force-dynamic";

// Admin only (header x-admin-token): it writes a document and scans the gift list on every call, so it must not be public.
// Proof that the store behind this deployment is Firestore and that a write is read back.
export async function GET(req: Request) {
  const want = process.env.ADMIN_TOKEN || "";
  const got = req.headers.get("x-admin-token") || "";
  const a = Buffer.from(want), b = Buffer.from(got);
  if (!want || a.length !== b.length || !timingSafeEqual(a, b)) return fail("Not allowed", 403);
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
  return ok(out, { headers: { "cache-control": "no-store" } });
}
