// The gift shelf: plain baskets, and the real Solana tokens that can fill each one.
// Mints, decimals and token programs were read from mainnet on Dec 2 2026 (spikes/mints*.json).
// Which candidate fills a basket is decided live by lib/pick.ts, never hard-coded.

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export type AssetFamily = "stock" | "gold" | "bitcoin" | "cash";

export type Candidate = {
  symbol: string;
  name: string;
  cgId: string;
  mint: string;
  program: "token" | "token-2022";
  decimals: number;
  issuer: string;
  /** Issuer publishes holder terms that cover a gift recipient. */
  termsPublished: boolean;
  /** Countries (ISO-2) where this issuer's token can't be held. Filled from lib/eligibility.ts. */
  issuerGroup: "xstocks" | "ondo" | "backpack" | "tether" | "paxos" | "matrixdock" | "coinbase" | "portal" | "circle";
  /** Issuer powers on the mint, read from mainnet. */
  powers: { permanentDelegate: boolean; pausable: boolean; transferFee: boolean; scaledUi: boolean; freeze: boolean };
};

export type Basket = {
  id: string;
  plain: string; // "A slice of America"
  short: string; // "the S&P 500"
  what: string; // one plain sentence for newcomers
  family: AssetFamily;
  rwaId: string | null; // Coingecko /rwas/{id}
  candidates: Candidate[];
  /** Reference ids (other chains / spot) used only for the cross-issuer median. */
  referenceIds?: string[];
};

const x = (p: Partial<Candidate["powers"]>): Candidate["powers"] => ({
  permanentDelegate: false, pausable: false, transferFee: false, scaledUi: false, freeze: false, ...p,
});
const XSTOCK_POWERS = x({ permanentDelegate: true, pausable: true, scaledUi: true, freeze: true });
const ONDO_POWERS = x({ pausable: true, scaledUi: true, freeze: true });
const BACKPACK_POWERS = x({ permanentDelegate: true, pausable: true, scaledUi: true, freeze: true });

export const BASKETS: Basket[] = [
  {
    id: "sp500",
    plain: "A slice of America",
    short: "the S&P 500",
    what: "A small share of the 500 biggest US companies, in one token that tracks the index fund SPY.",
    family: "stock",
    rwaId: "spdr-s-p-500-etf-trust",
    candidates: [
      { symbol: "SPYx", name: "SP500 xStock", cgId: "sp500-xstock", mint: "XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W", program: "token-2022", decimals: 8, issuer: "Backed (xStocks)", termsPublished: true, issuerGroup: "xstocks", powers: XSTOCK_POWERS },
      { symbol: "SPYon", name: "SPDR S&P 500 ETF (Ondo)", cgId: "spdr-s-p-500-etf-ondo-tokenized-etf", mint: "k18WJUULWheRkSpSquYGdNNmtuE2Vbw1hpuUi92ondo", program: "token-2022", decimals: 9, issuer: "Ondo Global Markets", termsPublished: true, issuerGroup: "ondo", powers: ONDO_POWERS },
      { symbol: "SPY", name: "SPDR S&P 500 (Backpack)", cgId: "state-street-spdr-s-p-500-etf-trust-backpack-securities", mint: "SPYBo66VJPFjh1pXMb9Le53kDYWTK1zzYVDeVRWtsbi", program: "token-2022", decimals: 6, issuer: "Backpack Securities", termsPublished: false, issuerGroup: "backpack", powers: BACKPACK_POWERS },
    ],
  },
  {
    id: "nvidia",
    plain: "NVIDIA",
    short: "NVIDIA",
    what: "A small piece of NVIDIA, the chip maker behind most AI computers, as a token that follows its share price.",
    family: "stock",
    rwaId: "nvidia",
    candidates: [
      { symbol: "NVDAx", name: "NVIDIA xStock", cgId: "nvidia-xstock", mint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh", program: "token-2022", decimals: 8, issuer: "Backed (xStocks)", termsPublished: true, issuerGroup: "xstocks", powers: XSTOCK_POWERS },
      { symbol: "NVDAon", name: "NVIDIA (Ondo)", cgId: "nvidia-ondo-tokenized-stock", mint: "gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo", program: "token-2022", decimals: 9, issuer: "Ondo Global Markets", termsPublished: true, issuerGroup: "ondo", powers: ONDO_POWERS },
    ],
  },
  {
    id: "apple",
    plain: "Apple",
    short: "Apple",
    what: "A small piece of Apple, as a token that follows its share price.",
    family: "stock",
    rwaId: "apple",
    candidates: [
      { symbol: "AAPLx", name: "Apple xStock", cgId: "apple-xstock", mint: "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp", program: "token-2022", decimals: 8, issuer: "Backed (xStocks)", termsPublished: true, issuerGroup: "xstocks", powers: XSTOCK_POWERS },
      { symbol: "AAPLon", name: "Apple (Ondo)", cgId: "apple-ondo-tokenized-stock", mint: "123mYEnRLM2LLYsJW3K6oyYh8uP1fngj732iG638ondo", program: "token-2022", decimals: 9, issuer: "Ondo Global Markets", termsPublished: true, issuerGroup: "ondo", powers: ONDO_POWERS },
    ],
  },
  {
    id: "tesla",
    plain: "Tesla",
    short: "Tesla",
    what: "A small piece of Tesla, as a token that follows its share price.",
    family: "stock",
    rwaId: "tesla",
    candidates: [
      { symbol: "TSLAx", name: "Tesla xStock", cgId: "tesla-xstock", mint: "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB", program: "token-2022", decimals: 8, issuer: "Backed (xStocks)", termsPublished: true, issuerGroup: "xstocks", powers: XSTOCK_POWERS },
      { symbol: "TSLAon", name: "Tesla (Ondo)", cgId: "tesla-ondo-tokenized-stock", mint: "KeGv7bsfR4MheC1CkmnAVceoApjrkvBhHYjWb67ondo", program: "token-2022", decimals: 9, issuer: "Ondo Global Markets", termsPublished: true, issuerGroup: "ondo", powers: ONDO_POWERS },
      { symbol: "TSLA", name: "Tesla (Backpack)", cgId: "tesla-backpack-securities", mint: "TSLAqBbv4CNCnzWFeB7LmydAyEiNMJtve7DYKLpdK4S", program: "token-2022", decimals: 6, issuer: "Backpack Securities", termsPublished: false, issuerGroup: "backpack", powers: BACKPACK_POWERS },
    ],
  },
  {
    id: "gold",
    plain: "Gold",
    short: "gold",
    what: "Real gold held in vaults, split into tokens. One token is one troy ounce (31 grams), so a $25 gift is a small fraction of a gram, about 0.2 g.",
    family: "gold",
    rwaId: "gold",
    candidates: [
      { symbol: "XAUt0", name: "Tether Gold", cgId: "tether-gold-tokens", mint: "AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P", program: "token", decimals: 6, issuer: "Tether", termsPublished: true, issuerGroup: "tether", powers: x({ freeze: true }) },
      { symbol: "PAXG", name: "PAX Gold", cgId: "pax-gold", mint: "5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW", program: "token-2022", decimals: 6, issuer: "Paxos", termsPublished: true, issuerGroup: "paxos", powers: x({ permanentDelegate: true, transferFee: true, freeze: true }) },
      { symbol: "XAUm", name: "Matrixdock Gold", cgId: "matrixdock-gold", mint: "5aLhp9VnUEKcsdtkfsf2DUgpJfomx7GmYVny24dHUZoB", program: "token-2022", decimals: 9, issuer: "Matrixdock", termsPublished: true, issuerGroup: "matrixdock", powers: x({ permanentDelegate: true, transferFee: true, pausable: true, freeze: true }) },
    ],
  },
  {
    id: "bitcoin",
    plain: "Some Bitcoin",
    short: "Bitcoin",
    what: "Bitcoin, the first digital currency, wrapped so it lives on Solana. Each token is backed by one real bitcoin.",
    family: "bitcoin",
    rwaId: null,
    referenceIds: ["bitcoin"],
    candidates: [
      { symbol: "cbBTC", name: "Coinbase Wrapped BTC", cgId: "coinbase-wrapped-btc", mint: "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij", program: "token", decimals: 8, issuer: "Coinbase", termsPublished: true, issuerGroup: "coinbase", powers: x({ freeze: true }) },
      { symbol: "WBTC", name: "Wrapped BTC (Portal)", cgId: "wrapped-bitcoin", mint: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh", program: "token", decimals: 8, issuer: "Wormhole Portal", termsPublished: true, issuerGroup: "portal", powers: x({}) },
    ],
  },
  {
    id: "dollars",
    plain: "Dollars",
    short: "dollars",
    what: "Digital US dollars (USDC), each one redeemable for a real dollar held by Circle.",
    family: "cash",
    rwaId: null,
    candidates: [
      { symbol: "USDC", name: "USD Coin", cgId: "usd-coin", mint: USDC_MINT, program: "token", decimals: 6, issuer: "Circle", termsPublished: true, issuerGroup: "circle", powers: x({ freeze: true }) },
    ],
  },
  {
    id: "euros",
    plain: "Euros",
    short: "euros",
    what: "Digital euros (EURC), each one redeemable for a real euro held by Circle.",
    family: "cash",
    rwaId: null,
    candidates: [
      { symbol: "EURC", name: "Euro Coin", cgId: "euro-coin", mint: "HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr", program: "token", decimals: 6, issuer: "Circle", termsPublished: true, issuerGroup: "circle", powers: x({ freeze: true }) },
    ],
  },
];

export const basketById = (id: string) => BASKETS.find((b) => b.id === id);
export const allCandidates = () => BASKETS.flatMap((b) => b.candidates.map((c) => ({ ...c, basket: b.id })));
export const candidateByMint = (mint: string) => allCandidates().find((c) => c.mint === mint);
export const candidateByCgId = (id: string) => allCandidates().find((c) => c.cgId === id);
export const allCgIds = () => Array.from(new Set([...allCandidates().map((c) => c.cgId), "bitcoin"]));

/** Asset colour token by family (information, not decoration: SPEC 9.2). */
export const familyColor = (f: AssetFamily) =>
  f === "stock" ? "var(--ribbon)" : f === "gold" ? "var(--foil)" : f === "bitcoin" ? "var(--btc)" : "var(--cash)";

/** Practice mode (devnet): mints we control that carry the same Token-2022 powers as the real token.
 * Values are priced off the real token they mirror. */
export type PracticeMint = { mint: string; symbol: string; program: "token" | "token-2022"; decimals: number; mirrors: string; multiplier: number };
export const PRACTICE: Record<string, PracticeMint> = {
  sp500: { mint: "84ADvV2w8pCrim1i6x3rtotA3xrBP3mX8EntSDw6B17g", symbol: "pSPY", program: "token-2022", decimals: 8, mirrors: "sp500-xstock", multiplier: 1.00747 },
  gold: { mint: "Gj1AyLzyimN1tUmrUnK8iweWYw2ugxJPqfVVJ1oJHCbe", symbol: "pXAU", program: "token-2022", decimals: 6, mirrors: "tether-gold-tokens", multiplier: 1 },
  dollars: { mint: "DVr3oCtiXYkiTSnZwyoqRtotwJMM3QPExk3ksUTJUmBX", symbol: "pUSD", program: "token", decimals: 6, mirrors: "usd-coin", multiplier: 1 },
  nvidia: { mint: "3jUeSMVkoK2qQpy6eLd8LpkS3BfrikGRa43JgVtB3Wpv", symbol: "pNVDA", program: "token-2022", decimals: 8, mirrors: "nvidia-xstock", multiplier: 1.00282 },
  apple: { mint: "2VKhkqGV5quYAcKUqhocaKnoV1iPfQzZhy2NCY1pGhmJ", symbol: "pAAPL", program: "token-2022", decimals: 8, mirrors: "apple-xstock", multiplier: 1 },
  tesla: { mint: "7eEGh2JSFQ1NPv5EsSviS6sHozdZ3sHQvAChkv2GGXrA", symbol: "pTSLA", program: "token-2022", decimals: 8, mirrors: "tesla-xstock", multiplier: 1 },
  bitcoin: { mint: "NhLP5yQrcmyg4DFbRnCpQrjykyGRSqJ8FyWVWJdav8n", symbol: "pBTC", program: "token", decimals: 8, mirrors: "coinbase-wrapped-btc", multiplier: 1 },
  euros: { mint: "9nPN61HWomr7bdiDfHJP6MZrkwcwAKvEZGADDZu1fDqM", symbol: "pEUR", program: "token", decimals: 6, mirrors: "euro-coin", multiplier: 1 },
};
// Another deployment can run its own practice mints: PRACTICE_MINTS_JSON={"sp500":"<mint>",...} (see scripts/create-practice-mints.mjs).
// Only the addresses change; decimals, program and multiplier stay as above. Server side only.
try {
  const override = JSON.parse(process.env.PRACTICE_MINTS_JSON || "{}") as Record<string, unknown>;
  for (const [k, v] of Object.entries(override)) if (PRACTICE[k] && typeof v === "string" && v.length >= 32) PRACTICE[k] = { ...PRACTICE[k], mint: v };
} catch {
  /* ignore a malformed override */
}
export const practiceByMint = (mint: string) => Object.entries(PRACTICE).find(([, p]) => p.mint === mint);
