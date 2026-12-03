import "server-only";
import { store, type PotMeta } from "./store";

/** Test pots made by reviewers and scripts. They never show on a public listing, whatever their "listed" flag says. */
export const isTestPot = (p: Pick<PotMeta, "slug" | "names">) => /^(judge|test|e2e|qa)[-_]/i.test(p.slug) || /^judge\b/i.test(p.names.trim());

/** Pots their organiser chose to list, newest first, without test pots. */
export async function publicPots(limit = 12): Promise<PotMeta[]> {
  const all = await store.listPots(Math.max(60, limit * 5)).catch(() => [] as PotMeta[]);
  return all.filter((p) => p.listed && !isTestPot(p)).sort((a, b) => b.createdTs - a.createdTs).slice(0, limit);
}
