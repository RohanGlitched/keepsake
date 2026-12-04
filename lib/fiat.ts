// Fiat currencies that Coingecko /simple/price (Pro) actually returns, probed live on Dec 2 2026
// The advertised supported_vs_currencies list has fewer.
// xdr, xau and xag came back too but are not currencies people are paid in, so they are left out.

export const FIATS: { code: string; name: string }[] = [
  { code: "usd", name: "US dollar" }, { code: "eur", name: "Euro" }, { code: "gbp", name: "British pound" },
  { code: "inr", name: "Indian rupee" }, { code: "ngn", name: "Nigerian naira" }, { code: "php", name: "Philippine peso" },
  { code: "kes", name: "Kenyan shilling" }, { code: "ugx", name: "Ugandan shilling" }, { code: "ghs", name: "Ghanaian cedi" },
  { code: "xof", name: "West African CFA franc" }, { code: "xaf", name: "Central African CFA franc" }, { code: "zmw", name: "Zambian kwacha" },
  { code: "etb", name: "Ethiopian birr" }, { code: "mad", name: "Moroccan dirham" }, { code: "egp", name: "Egyptian pound" },
  { code: "jod", name: "Jordanian dinar" }, { code: "lbp", name: "Lebanese pound" }, { code: "lkr", name: "Sri Lankan rupee" },
  { code: "bdt", name: "Bangladeshi taka" }, { code: "pkr", name: "Pakistani rupee" }, { code: "mmk", name: "Myanmar kyat" },
  { code: "khr", name: "Cambodian riel" }, { code: "vnd", name: "Vietnamese dong" }, { code: "thb", name: "Thai baht" },
  { code: "myr", name: "Malaysian ringgit" }, { code: "sgd", name: "Singapore dollar" }, { code: "idr", name: "Indonesian rupiah" },
  { code: "hkd", name: "Hong Kong dollar" }, { code: "twd", name: "New Taiwan dollar" }, { code: "krw", name: "South Korean won" },
  { code: "jpy", name: "Japanese yen" }, { code: "cny", name: "Chinese yuan" }, { code: "kzt", name: "Kazakhstani tenge" },
  { code: "uzs", name: "Uzbekistani som" }, { code: "azn", name: "Azerbaijani manat" }, { code: "amd", name: "Armenian dram" },
  { code: "gel", name: "Georgian lari" }, { code: "uah", name: "Ukrainian hryvnia" }, { code: "rub", name: "Russian ruble" },
  { code: "pln", name: "Polish zloty" }, { code: "czk", name: "Czech koruna" }, { code: "huf", name: "Hungarian forint" },
  { code: "ron", name: "Romanian leu" }, { code: "bgn", name: "Bulgarian lev" }, { code: "isk", name: "Icelandic krona" },
  { code: "nok", name: "Norwegian krone" }, { code: "sek", name: "Swedish krona" }, { code: "dkk", name: "Danish krone" },
  { code: "chf", name: "Swiss franc" }, { code: "try", name: "Turkish lira" }, { code: "ils", name: "Israeli shekel" },
  { code: "sar", name: "Saudi riyal" }, { code: "aed", name: "UAE dirham" }, { code: "kwd", name: "Kuwaiti dinar" },
  { code: "bhd", name: "Bahraini dinar" }, { code: "mxn", name: "Mexican peso" }, { code: "gtq", name: "Guatemalan quetzal" },
  { code: "hnl", name: "Honduran lempira" }, { code: "crc", name: "Costa Rican colon" }, { code: "dop", name: "Dominican peso" },
  { code: "jmd", name: "Jamaican dollar" }, { code: "cop", name: "Colombian peso" }, { code: "pen", name: "Peruvian sol" },
  { code: "clp", name: "Chilean peso" }, { code: "ars", name: "Argentine peso" }, { code: "uyu", name: "Uruguayan peso" },
  { code: "bob", name: "Bolivian boliviano" }, { code: "brl", name: "Brazilian real" }, { code: "cad", name: "Canadian dollar" },
  { code: "aud", name: "Australian dollar" }, { code: "nzd", name: "New Zealand dollar" }, { code: "pgk", name: "Papua New Guinean kina" },
  { code: "zar", name: "South African rand" },
];
export const FIAT_CODES = FIATS.map((f) => f.code);

/**
 * Currencies Coingecko's chart endpoints refuse (`400 invalid vs_currency`), checked against /simple/supported_vs_currencies
 * on Dec 4 2026. /simple/price still prices them, so they get a price today but no history of their own: their year is the
 * dollar series scaled at today's rate, and every API answer says so (`converted`).
 */
export const NO_HISTORY = new Set([
  "kes", "ugx", "ghs", "xof", "xaf", "zmw", "etb", "mad", "egp", "jod", "lbp", "khr", "kzt", "uzs", "azn", "amd", "ron", "bgn", "isk",
  "gtq", "hnl", "crc", "dop", "jmd", "cop", "pen", "uyu", "bob", "pgk",
]);
/** The currencies with a real Coingecko price history of their own. */
export const HISTORY_FIATS = FIAT_CODES.filter((c) => !NO_HISTORY.has(c));
export const hasHistory = (c: string) => isFiat(c) && !NO_HISTORY.has(c.toLowerCase());
/** The label every converted series carries. */
export const CONVERTED_NOTE = "converted at today's rate";
/** The sentence to print wherever a currency story would otherwise be told for a converted currency. No "held steady", no "weakened". */
export const CONVERTED_COPY = "No local price history: shown as the dollar change at today's rate";
export const isFiat = (c: string) => FIAT_CODES.includes(c.toLowerCase());
export const fiatName = (c: string) => FIATS.find((f) => f.code === c.toLowerCase())?.name ?? c.toUpperCase();

/** Country (ISO-2) to its everyday currency, for the default picker value. */
const COUNTRY_FIAT: Record<string, string> = {
  US: "usd", IN: "inr", GB: "gbp", AE: "aed", NG: "ngn", PH: "php", KE: "kes", UG: "ugx", GH: "ghs", SN: "xof", CI: "xof",
  CM: "xaf", ZM: "zmw", ET: "etb", MA: "mad", EG: "egp", JO: "jod", LB: "lbp", LK: "lkr", BD: "bdt", PK: "pkr", MM: "mmk",
  KH: "khr", VN: "vnd", TH: "thb", MY: "myr", SG: "sgd", ID: "idr", HK: "hkd", TW: "twd", KR: "krw", JP: "jpy", CN: "cny",
  KZ: "kzt", UZ: "uzs", AZ: "azn", AM: "amd", GE: "gel", UA: "uah", RU: "rub", PL: "pln", CZ: "czk", HU: "huf", RO: "ron",
  BG: "bgn", IS: "isk", NO: "nok", SE: "sek", DK: "dkk", CH: "chf", TR: "try", IL: "ils", SA: "sar", KW: "kwd", BH: "bhd",
  MX: "mxn", GT: "gtq", HN: "hnl", CR: "crc", DO: "dop", JM: "jmd", CO: "cop", PE: "pen", CL: "clp", AR: "ars", UY: "uyu",
  BO: "bob", BR: "brl", CA: "cad", AU: "aud", NZ: "nzd", PG: "pgk", ZA: "zar",
  DE: "eur", FR: "eur", ES: "eur", IT: "eur", NL: "eur", BE: "eur", IE: "eur", PT: "eur", AT: "eur", FI: "eur", GR: "eur",
};
export const fiatForCountry = (cc?: string | null) => (cc && COUNTRY_FIAT[cc.toUpperCase()]) || "usd";

/** Formats money the way people in that currency read it. Long currencies shrink their decimals. */
export function formatFiat(value: number | null | undefined, code: string, opts: { compact?: boolean; precise?: boolean; whole?: boolean } = {}) {
  if (value == null || !Number.isFinite(value)) return "—";
  const cur = code.toUpperCase();
  const abs = Math.abs(value);
  const maxFrac = opts.whole && abs >= 10 ? 0 : opts.precise ? (abs < 1 ? 4 : 2) : abs >= 1000 ? 0 : abs >= 1 ? 2 : 4;
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: cur,
      currencyDisplay: "narrowSymbol",
      notation: opts.compact && abs >= 1e6 ? "compact" : "standard",
      maximumFractionDigits: maxFrac,
      minimumFractionDigits: Math.min(maxFrac, abs >= 1000 || opts.whole ? 0 : 2),
    }).format(value);
  } catch {
    return `${cur} ${value.toFixed(2)}`;
  }
}

export const formatPct = (p: number | null | undefined, digits = 1) =>
  p == null || !Number.isFinite(p) ? "—" : `${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p).toFixed(digits)}%`;

export const COUNTRIES: { code: string; name: string }[] = [
  ["IN", "India"], ["PH", "Philippines"], ["NG", "Nigeria"], ["AE", "United Arab Emirates"], ["KE", "Kenya"], ["ID", "Indonesia"],
  ["MX", "Mexico"], ["PK", "Pakistan"], ["BD", "Bangladesh"], ["VN", "Vietnam"], ["TH", "Thailand"], ["MY", "Malaysia"],
  ["SG", "Singapore"], ["HK", "Hong Kong"], ["JP", "Japan"], ["KR", "South Korea"], ["TW", "Taiwan"], ["LK", "Sri Lanka"],
  ["GH", "Ghana"], ["UG", "Uganda"], ["ZA", "South Africa"], ["EG", "Egypt"], ["MA", "Morocco"], ["SA", "Saudi Arabia"],
  ["TR", "Turkey"], ["BR", "Brazil"], ["AR", "Argentina"], ["CO", "Colombia"], ["CL", "Chile"], ["PE", "Peru"],
  ["US", "United States"], ["GB", "United Kingdom"], ["CA", "Canada"], ["AU", "Australia"], ["NZ", "New Zealand"],
  ["DE", "Germany"], ["FR", "France"], ["ES", "Spain"], ["IT", "Italy"], ["NL", "Netherlands"], ["BE", "Belgium"],
  ["IE", "Ireland"], ["CH", "Switzerland"], ["SE", "Sweden"], ["NO", "Norway"], ["PL", "Poland"], ["IL", "Israel"],
  ["RU", "Russia"], ["IR", "Iran"], ["KP", "North Korea"], ["CU", "Cuba"], ["SY", "Syria"], ["VE", "Venezuela"],
].map(([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name));
/** A real ISO 3166 region (not "ZZ" or "QQ"), checked against the runtime's own region names. */
export const isCountry = (cc: string) => {
  if (!/^[A-Z]{2}$/.test(cc)) return false;
  try {
    const n = new Intl.DisplayNames(["en"], { type: "region" }).of(cc);
    return !!n && n !== cc && !/unknown/i.test(n);
  } catch {
    return /^[A-Z]{2}$/.test(cc);
  }
};
export const countryName = (cc: string) => COUNTRIES.find((c) => c.code === cc)?.name ?? cc;
