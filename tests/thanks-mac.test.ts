import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/solana/relayer", () => ({ readGift: async () => null, vaultBalance: async () => 0 }));
vi.mock("@/lib/rpc", () => ({ giftConn: () => ({}) }));
vi.mock("@/lib/market", () => ({ getPriceBook: async () => ({}), priceIn: () => null }));
vi.mock("@/lib/potprice", () => ({ potPricing: async () => ({}) }));
import { signThanks, thanksValid } from "@/lib/actions-server";

describe("signed thanks link", () => {
  it("accepts what we signed and nothing else", () => {
    const s = signThanks("pot-a", "ACC1", "Honest", "hi");
    expect(thanksValid("pot-a", "ACC1", "Honest", "hi", s.exp, s.t)).toBe(true);
    expect(thanksValid("pot-a", "ACC1", "Mallory was here", "hi", s.exp, s.t)).toBe(false);
    expect(thanksValid("pot-a", "ACC1", "Honest", "other note", s.exp, s.t)).toBe(false);
    expect(thanksValid("pot-a", "ACC2", "Honest", "hi", s.exp, s.t)).toBe(false);
    expect(thanksValid("pot-b", "ACC1", "Honest", "hi", s.exp, s.t)).toBe(false);
    expect(thanksValid("pot-a", "ACC1", "Honest", "hi", s.exp, null)).toBe(false);
  });
  it("expires", () => {
    const s = signThanks("pot-a", "ACC1", "Honest", "hi", -5);
    expect(thanksValid("pot-a", "ACC1", "Honest", "hi", s.exp, s.t)).toBe(false);
  });
});
