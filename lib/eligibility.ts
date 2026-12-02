// Who can hold what. A conservative union of the issuers' own published restrictions.
// Sources (read Dec 2 2026): Ondo docs (docs.ondo.finance/ondo-global-markets/eligibility),
// Kraken xStocks availability pages. Self-declared by the recipient; no KYC. Not legal advice.
import type { Basket, Candidate } from "./catalogue";

export const ELIGIBILITY_VERSION = "2026-12-02";

export const SANCTIONED = ["RU", "BY", "IR", "KP", "CU", "SY", "SD", "SS", "SO", "LY", "MM", "AF", "VE"];
const EEA = ["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IS", "IE", "IT", "LV", "LI", "LT", "LU", "MT", "NL", "NO", "PL", "PT", "RO", "SK", "SI", "ES", "SE"];
/** Tokenized stocks (xStocks, Ondo, Backpack) are not offered here. */
export const NO_STOCKS = ["US", "CA", "GB", "CH", "AU", ...EEA, "BR", "HK", "SG", "MY"];

export type Eligibility = { ok: boolean; reason?: string; swapTo?: string };

export function candidateAllowed(c: Candidate, country: string): boolean {
  const cc = country.toUpperCase();
  if (SANCTIONED.includes(cc)) return false;
  if (["xstocks", "ondo", "backpack"].includes(c.issuerGroup)) return !NO_STOCKS.includes(cc);
  if (c.issuerGroup === "tether" && cc === "US") return false; // XAUt0 excludes US persons
  return true;
}

/** What happens to a basket for someone living in `country`. */
export function basketFor(b: Basket, country: string, countryLabel: string, name = "They"): Eligibility {
  const cc = country.toUpperCase();
  if (SANCTIONED.includes(cc)) return { ok: false, reason: `Keepsake can't send gifts to people in ${countryLabel}.` };
  if (b.candidates.some((c) => candidateAllowed(c, cc))) return { ok: true };
  return {
    ok: false,
    swapTo: "gold",
    reason: `Tokenized stocks aren't offered to people in ${countryLabel}. ${name === "They" ? "The" : `${name}'s`} gift will be gold instead.`,
  };
}
