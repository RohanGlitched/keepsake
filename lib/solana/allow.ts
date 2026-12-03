import { BASKETS, PRACTICE } from "../catalogue";

// The only mints the sponsored paths (claim prepare, chip build) will touch. A gift made directly on
// the program with any other mint still works for its holder, but the relayer will not pay for it.
const MINTS = new Set<string>([...Object.values(PRACTICE).map((p) => p.mint), ...BASKETS.flatMap((b) => b.candidates.map((c) => c.mint))]);
export const mintAllowed = (mint: string) => MINTS.has(mint);
