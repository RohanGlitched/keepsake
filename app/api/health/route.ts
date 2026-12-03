import { relayer, relayerBalance, FLOORS, relayerConfigured } from "@/lib/solana/relayer";
import { programId } from "@/lib/solana/program";
import { CLUSTER } from "@/lib/rpc";
import { cgMetaShared } from "@/lib/cg";
import { ok } from "@/lib/api";

export const dynamic = "force-dynamic";

// Relayer balance against each action class's floor (PLAYBOOK J7), plus Coingecko usage this month.
export async function GET() {
  const bal = relayerConfigured() ? await relayerBalance() : null;
  const m = await cgMetaShared();
  return ok({
    cluster: CLUSTER,
    program: programId().toBase58(),
    relayer: relayerConfigured() ? relayer().publicKey.toBase58() : null,
    balanceSol: bal,
    floors: FLOORS,
    classes: Object.fromEntries(Object.entries(FLOORS).map(([k, v]) => [k, bal == null ? "unknown" : bal >= v ? "ok" : "paused"])),
    coingecko: { month: m.month, calls: m.calls, byEndpoint: m.byEndpoint },
  }, { headers: { "cache-control": "public, s-maxage=30, stale-while-revalidate=120" } });
}
