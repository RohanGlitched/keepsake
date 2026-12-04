import { relayer, relayerBalance, FLOORS, relayerConfigured } from "@/lib/solana/relayer";
import { programId } from "@/lib/solana/program";
import { CLUSTER } from "@/lib/rpc";
import { cgMetaShared, MONTHLY_BUDGET } from "@/lib/cg";
import { cgKeyPresent } from "@/lib/choose";
import { ok } from "@/lib/api";
import { lastKeeperRun, lastKeeperFailure, KEEPER_STALE_MIN } from "@/lib/solana/keeper";
import { DAILY_RENT_BUDGET, rentPerGiftSol, MAX_UNOPENED_PER_SENDER, MAX_SEAL_DAYS, rentUsedToday } from "@/lib/solana/relayer";
import { store } from "@/lib/store";
import { fixturesOn } from "@/lib/cgfixtures";

export const dynamic = "force-dynamic";

// Relayer balance against each action class's floor, Coingecko usage this month, and what is switched off.
// `capabilities` is what a banner should read: every page works without a relayer, only sending needs it.
export async function GET() {
  const relayerOn = relayerConfigured();
  const bal = relayerOn ? await relayerBalance() : null;
  const m = await cgMetaShared();
  const cgOn = cgKeyPresent();
  const keeper = await lastKeeperRun().catch(() => null);
  const usedPct = Math.round((m.calls / MONTHLY_BUDGET) * 1000) / 10;
  const budgetAlert = usedPct >= 50 ? `Coingecko budget alert: ${usedPct}% of this month's ${MONTHLY_BUDGET.toLocaleString("en")} calls are used.` : null;
  const failure = await lastKeeperFailure().catch(() => null);
  const ageMin = keeper ? Math.round((Date.now() - keeper.ts) / 60000) : null;
  const keeperState = !keeper ? "never-ran" : ageMin! > KEEPER_STALE_MIN ? "stale" : "ok";
  const [liveGifts, rentUsed, perGift] = await Promise.all([store.countLive().catch(() => null), rentUsedToday().catch(() => null), rentPerGiftSol()]);
  return ok({
    cluster: CLUSTER,
    program: programId().toBase58(),
    relayer: relayerOn ? relayer().publicKey.toBase58() : null,
    balanceSol: bal,
    floors: FLOORS,
    // The keeper (cron on the VM, every 5 minutes): when it last ran, how many unfinished gifts exist, how many it checked and acted on.
    // The run record is read from Firestore (never an instance's memory), and `state` is "stale" when it is older than the cron's rhythm allows.
    keeper: keeper ? { state: keeperState, lastRunAt: new Date(keeper.ts).toISOString(), ageMinutes: ageMin, staleAfterMinutes: KEEPER_STALE_MIN, live: keeper.live, checked: keeper.checked, acted: keeper.acted, errors: keeper.errors, durationMs: keeper.ms ?? null, note: keeper.note ?? null, lastFailure: failure && failure.ts > keeper.ts ? { at: new Date(failure.ts).toISOString(), note: failure.note } : null } : { state: keeperState },
    // Rent the fee wallet has fronted and not yet got back: one Gift account plus its vault per gift that is still on chain.
    rentLocked: {
      liveGifts,
      estimatedSol: liveGifts == null ? null : Math.round(liveGifts * perGift * 10000) / 10000,
      perGiftSol: Math.round(perGift * 100000) / 100000,
      // The counter and its cap are not published (that would hand a target to anyone who wants to use it up).
      dailyBudget: rentUsed != null && rentUsed >= DAILY_RENT_BUDGET ? "used up for today" : "within budget",
      maxUnopenedPerSender: MAX_UNOPENED_PER_SENDER,
      maxSealDays: MAX_SEAL_DAYS,
    },
    classes: Object.fromEntries(Object.entries(FLOORS).map(([k, v]) => [k, bal == null ? "unknown" : bal >= v ? "ok" : "paused"])),
    capabilities: {
      coingecko: fixturesOn() ? "recorded-fixtures" : cgOn ? "ok" : "key-missing",
      sending: relayerOn ? (bal != null && bal < FLOORS.create ? "paused-low-balance" : "ok") : "relayer-missing",
      off: [
        ...(fixturesOn() ? ["DEMO_FIXTURES=1: Coingecko answers come from recorded real responses, not live calls."] : []),
        ...(keeperState === "ok" ? [] : [keeper ? `The keeper last ran ${ageMin} minutes ago (it should run every 5), so sealed gifts may not open on their own until it catches up. Opening by hand still works.` : "The keeper has not reported yet, so sealed gifts may not open on their own. Opening by hand still works."]),
        ...(cgOn ? [] : ["Coingecko key missing: live prices, picks and quotes are off."]),
        ...(budgetAlert ? [budgetAlert] : []),
        ...(relayerOn ? [] : ["No relayer key: read-only mode. Every page and the quote work; sending, opening and chip-ins are off."]),
      ],
    },
    // Month-to-date across every instance (the same number Docs shows). Stored in Firestore on Vercel, in .data/ on a laptop.
    coingecko: { month: m.month, calls: m.calls, budget: MONTHLY_BUDGET, usedPct, alert: budgetAlert, byEndpoint: m.byEndpoint },
  }, { headers: { "cache-control": "public, s-maxage=30, stale-while-revalidate=30" } });
}
