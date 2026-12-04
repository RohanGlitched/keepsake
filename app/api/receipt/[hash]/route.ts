import { store } from "@/lib/store";

export const revalidate = 600;

// The stored receipt exactly as the server hashes it: the browser re-stringifies this JSON and checks the SHA-256.
export async function GET(_req: Request, ctx: { params: Promise<{ hash: string }> }) {
  const { hash: raw } = await ctx.params;
  const hash = raw.replace(/\.json$/, "");
  if (!/^[0-9a-f]{64}$/.test(hash)) return Response.json({ error: "Not a receipt hash" }, { status: 400 });
  const r = await store.getReceipt(hash).catch(() => null);
  if (!r) return Response.json({ error: "No receipt with that hash" }, { status: 404 });
  return new Response(JSON.stringify(r), { headers: { "content-type": "application/json", "cache-control": "public, max-age=600" } });
}
