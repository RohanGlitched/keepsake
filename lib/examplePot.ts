import "server-only";
import { publicPots } from "./pots";

export type ExamplePot = { slug: string; names: string; guests: number; totalUsd: number; goalUsd: number | null; basket: string; recent: { name: string; usd: number; team: boolean }[] };

/** The one example pot every page shows (landing, /pot, the pot page): the live listed pot with its real totals, or null. */
export async function examplePot(): Promise<ExamplePot | null> {
  const pots = await publicPots(20).catch(() => []);
  const p = pots.find((x) => x.demo) ?? pots.find((x) => x.chips.length > 0) ?? pots[0];
  if (!p) return null;
  return { slug: p.slug, names: p.names, guests: p.chips.length, totalUsd: p.chips.reduce((s, c) => s + c.usd, 0), goalUsd: p.goalUsd, basket: p.basket, recent: p.chips.slice(-4).reverse().map((c) => ({ name: c.name, usd: c.usd, team: Boolean(c.practice) })) };
}
