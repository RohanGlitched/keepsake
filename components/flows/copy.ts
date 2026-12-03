// Plain-word copy shared by the send, gift, pot and try flows.
// Rule: say what it means before any technical name. Technical names live in a "details" fold.

export const OCCASIONS = [
  { id: "birthday", label: "Birthday", gift: "A birthday gift", note: (n: string) => `Happy birthday, ${n}! Here is your first slice of something real.`, sign: "Love, Aunt Rita" },
  { id: "wedding", label: "Wedding", gift: "A wedding gift", note: (n: string) => `Congratulations, ${n}! Start your life together with something that grows.`, sign: "With love, your friends" },
  { id: "baby", label: "New baby", gift: "For the new baby", note: (n: string) => `Welcome to the world, ${n}! This is for your future.`, sign: "Love from all of us" },
  { id: "graduation", label: "Graduation", gift: "A graduation gift", note: (n: string) => `Well done, ${n}! Your first step into the real world, with a little something behind you.`, sign: "So proud of you" },
  { id: "thank-you", label: "Thank you", gift: "A thank-you", note: (n: string) => `Thank you, ${n}. This is a small way to say it properly.`, sign: "With thanks" },
  { id: "anniversary", label: "Work anniversary", gift: "A work anniversary gift", note: (n: string) => `Thank you for another year, ${n}. Here is something that stays with you.`, sign: "From the team" },
  { id: "just-because", label: "Just because", gift: "A gift", note: (n: string) => `Thinking of you, ${n}. This is for you, just because.`, sign: "Love, a friend" },
] as const;

export const occasionById = (id: string) => OCCASIONS.find((o) => o.id === id) ?? OCCASIONS[0];
export const occasionGift = (id?: string) => (id === "sample" ? "A sample gift" : OCCASIONS.find((o) => o.id === id)?.gift ?? "A gift");

/** The one-line status every flow shows, in plain words. */
export const PRACTICE_LINE = "This is a practice version. Nothing is charged and no real money moves. The prices are live, so the numbers are the real ones.";

/** Plain meaning of the words people stumble on. */
export const PLAIN = {
  passphrase: "A passphrase is a secret word you add so the link alone is not enough. Say it on the phone or write it inside the printed card. Skip it if you are only sending a link.",
  postage: "A small fixed charge (25 cents) that pays for the network to hold and deliver the gift. It is not a tax and it is shown so nothing is hidden.",
  fee: "Keepsake's fee: 1% of the gift, at least 25 cents.",
  vault: "A locked box on the Solana network that belongs to this one gift.",
  issuer: (name: string) =>
    `One honest limit. ${name}, the company that created this token, keeps the power to freeze it, move it or take it back, for example after a court order. Keepsake cannot stop that. Your link is the only key to the vault, but that company's power sits above it. It is rare, and it is the price of holding a token that tracks a real asset.`,
  issuerGeneric: "One honest limit. The company that creates this kind of token keeps the power to freeze it, move it or take it back, for example after a court order. Keepsake cannot stop that. Your link is the only key to the vault, but that power sits above it. It is rare.",
};

/** The message a recipient can send when a link does not open. */
export const resendMessage = "Hi, the Keepsake link you sent me did not open. Could you send the whole link again? It is long, and some apps cut it off. If it still fails, you can print the card from your side instead.";

export const fmtDate = (ts: number) => new Date(ts * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Catalogue basket id to a pass finish (server-safe copy of the Pass helper). */
export const passAsset = (id: string): "sp" | "gold" | "btc" | "nv" | "cash" =>
  id === "sp500" ? "sp" : id === "gold" ? "gold" : id === "bitcoin" ? "btc" : id === "nvidia" ? "nv" : id === "dollars" || id === "euros" ? "cash" : "sp";

/** Currency names the way people say them: "rupee" and "rupees", not "Indian rupee" used as a plural. */
const SAME_PLURAL = new Set(["naira", "yen", "yuan", "renminbi", "won", "baht", "rand", "dong", "rupiah", "ringgit", "shekel", "krona"]);
export function fiatWord(name: string): { one: string; many: string } {
  const last = name.trim().split(/\s+/).pop()!.toLowerCase();
  const one = last === "sterling" ? "pound" : last;
  return { one, many: SAME_PLURAL.has(one) || one.endsWith("s") ? one : `${one}s` };
}
