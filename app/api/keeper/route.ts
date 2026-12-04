import { timingSafeEqual } from "node:crypto";
import { runKeeper, recordKeeperFailure } from "@/lib/solana/keeper";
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
  // The cron wrapper on the VM reports a run that never reached us (timeout, killed, no network) in this header.
  const reported = req.headers.get("x-keeper-error");
  if (reported) { await recordKeeperFailure(`cron: ${reported}`).catch(() => {}); return ok({ recorded: true }); }
  let out;
  try { out = await runKeeper(); } catch (e) {
    const msg = e instanceof Error ? e.message.slice(0, 200) : "unknown";
    await recordKeeperFailure(msg).catch(() => {});
    return fail(`Keeper run failed: ${msg}`, 500);
  }
  const warm = await prewarm().catch(() => ({ warmed: 0, failed: 0, baselines: 0 }));
  return ok({ ...out, warm });
}
