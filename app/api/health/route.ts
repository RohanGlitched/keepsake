import { relayer, relayerBalance, FLOORS, relayerConfigured } from "@/lib/solana/relayer";
import { programId } from "@/lib/solana/program";
import { CLUSTER } from "@/lib/rpc";
import { cgMetaShared, MONTHLY_BUDGET } from "@/lib/cg";
import { cgKeyPresent } from "@/lib/choose";
import { ok } from "@/lib/api";
import { lastKeeperRun } from "@/lib/solana/keeper";
import { fixturesOn } from "@/lib/cgfixtures";

export const dynamic = "force-dynamic";

// Relayer balance against each action class's floor (PLAYBOOK J7), Coingecko usage this month, and what is switched off.
// `capabilities` is what a banner should read: every page works without a relayer, only sending needs it.
export async function GET() {
  const relayerOn = relayerConfigured();
  const bal = relayerOn ? await relayerBalance() : null;
  const m = await cgMetaShared();
  const cgOn = cgKeyPresent();
  const keeper = await lastKeeperRun().catch(() => null);
  return ok({
    cluster: CLUSTER,
    program: programId().toBase58(),
    relayer: relayerOn ? relayer().publicKey.toBase58() : null,
    balanceSol: bal,
    floors: FLOORS,
    // The keeper (cron on the VM, every 5 minutes): when it last ran, how many unfinished gifts exist, how many it checked and acted on.
    keeper: keeper ? { lastRunAt: new Date(keeper.ts).toISOString(), ageMinutes: Math.round((Date.now() - keeper.ts) / 60000), live: keeper.live, checked: keeper.checked, acted: keeper.acted, errors: keeper.errors } : null,
    classes: Object.fromEntries(Object.entries(FLOORS).map(([k, v]) => [k, bal == null ? "unknown" : bal >= v ? "ok" : "paused"])),
    capabilities: {
      coingecko: fixturesOn() ? "recorded-fixtures" : cgOn ? "ok" : "key-missing",
      sending: relayerOn ? (bal != null && bal < FLOORS.create ? "paused-low-balance" : "ok") : "relayer-missing",
      off: [
        ...(fixturesOn() ? ["DEMO_FIXTURES=1: Coingecko answers come from recorded real responses, not live calls."] : []),
        ...(cgOn ? [] : ["Coingecko key missing: live prices, picks and quotes are off."]),
        ...(relayerOn ? [] : ["No relayer key: read-only mode. Every page and the quote work; sending, opening and chip-ins are off."]),
      ],
    },
    // Month-to-date across every instance (the same number Docs shows). Stored in Firestore on Vercel, in .data/ on a laptop.
    coingecko: { month: m.month, calls: m.calls, budget: MONTHLY_BUDGET, byEndpoint: m.byEndpoint },
  }, { headers: { "cache-control": "public, s-maxage=30, stale-while-revalidate=120" } });
}
