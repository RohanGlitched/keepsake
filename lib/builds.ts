import "server-only";
import { cacheGet, cacheSet } from "./cache";

// What the server decided when it built a create transaction, kept until the signed tx comes back.
export type Build = {
  basket: string; requested: string; usd: number; country: string; amountRaw: string; receiptHash: string; sender: string;
  kind: "single" | "pot"; unlockTs: number; mirrors: string; symbol: string; priceUsd: number;
};
export const rememberBuild = (gift: string, b: Build) => cacheSet("build", gift, b);
export function recallBuild(gift: string): Build | null {
  const e = cacheGet<Build>("build", gift);
  return e && Date.now() - e.fetchedAt < 15 * 60_000 ? e.data : null;
}
