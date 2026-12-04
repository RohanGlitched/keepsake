import { timingSafeEqual } from "node:crypto";
import { runKeeper } from "@/lib/solana/keeper";
import { fail, ok } from "@/lib/api";
import { prewarm } from "@/lib/warm";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST with header x-admin-token. Called by the worker VM every few minutes (never a Vercel cron).
// Does the permissionless chores: opens accepted gifts after their date, refunds cancelled pots,
// closes leftover Contribution accounts, sweeps emptied vaults.
export async function POST(req: Request) {
  const want = process.env.ADMIN_TOKEN || "";
  const got = req.headers.get("x-admin-token") || "";
  const a = Buffer.from(want), b = Buffer.from(got);
  if (!want || a.length !== b.length || !timingSafeEqual(a, b)) return fail("Not allowed", 403);
  let out;
  try { out = await runKeeper(); } catch (e) { return fail(`Keeper run failed: ${e instanceof Error ? e.message.slice(0, 200) : "unknown"}`, 500); }
  const warm = await prewarm().catch(() => ({ warmed: 0, failed: 0, baselines: 0 }));
  return ok({ ...out, warm });
}
