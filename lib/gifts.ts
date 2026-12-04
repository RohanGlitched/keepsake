import "server-only";
import { basketById, BASKETS, PRACTICE, practiceByMint, type AssetFamily } from "./catalogue";
import { getChart, getPriceBook, getRange, lttb, priceIn } from "./market";
import { rawToUi } from "./amount";
import { readGift, vaultBalance, listChips } from "./solana/relayer";
import { store, type GiftMeta } from "./store";
import type { GiftAccount } from "./solana/program";
import { readMints, giftConn, CLUSTER } from "./rpc";
import { resolveClosed } from "./closed";
import { fiatForCountry, CONVERTED_COPY } from "./fiat";
import { getBaseline } from "./timemachine";
import { fiatGap, cashOutCost, holdersOf, hourlyHistory, type FiatGap } from "./cgdata";

export type GiftState =
  | "sealed" | "ready" | "accepted" | "opened" | "cancelled" | "emptied" | "paused" | "not-found" | "gone";

export type GiftView = {
  address: string;
  sample: boolean;
  state: GiftState;
  meta: Omit<GiftMeta, "note"> & { note: GiftMeta["note"] };
  account: GiftAccount | null;
  basket: { id: string; plain: string; short: string; what: string; family: AssetFamily };
  fiat: string;
  /** Why this currency: the recipient country the sender chose, the viewer's own pick, or their IP as a fallback. */
  fiatSource: "sender-choice" | "viewer" | "ip";
  tokenUi: number;
  valueNow: number | null;
  valueAtGift: number | null;
  usdNow: number | null;
  pctSinceFiat: number | null;
  pctSinceUsd: number | null;
  yearAgo: { value: number; pctFiat: number; pctUsd: number | null } | null;
  /** True when the gift is under 24 hours old: no change is shown, the sender's amount is the baseline. */
  justGiven: boolean;
  /** Hours since the gift was wrapped (the sample counts a year). */
  ageHours: number;
  /** Where the baseline came from: the sender's dollars at wrapping (stored on the gift), or the price series when the gift has no stored amount. */
  baseline: "sender" | "series";
  /**
   * ONE time basis for every "since the gift" number: the sender's dollars at wrapping against the value now, in
   * dollars and in the viewer's currency. Show this pair as the hero. Null percentages while the gift is under 24 hours old.
   */
  since: {
    fromTs: number;
    justGiven: boolean;
    label: string;
    usd: { then: number | null; now: number | null; pct: number | null };
    fiat: { code: string; then: number | null; now: number | null; pct: number | null };
  };
  /**
   * What the vault actually holds, so the page never calls a practice token real. `kind: "practice"` means a devnet stand-in
   * (symbol pSPY) for `standsInFor` (SPYx, the real token the gift is priced as and `heldBy`/`cashOut` describe).
   * Suggested copy: "Practice token pSPY, standing in for SPYx (real: held by 86,309)".
   */
  token: { kind: "practice" | "real" | "sample"; symbol: string; standsInFor: string | null; standsInForName: string | null; /** Practice gifts: the devnet mint in the vault, and the mainnet mint of the real token `heldBy`, `cashOut` and the price describe. */ practiceMint?: string; realMint?: string | null };
  /** How many people hold the REAL token the gift is priced as (mainnet, Coingecko onchain), or null. For a practice gift that is not the practice token: say "the real SPYx is held by N people". */
  heldBy: { count: number | null; top10Pct: number | null; symbol: string } | null;
  /** "If this were real, selling today gives about X after costs": a read-only Jupiter sell quote for the gift's value, or null. */
  cashOut: { symbol: string; sellUsd: number; receiveUsd: number; receiveFiat: number | null; costPct: number; route: string; fetchedAt: number } | null;
  /** Hourly prices since the gift (up to 7 days) in the viewer's currency; granularity says what Coingecko returned. Empty when unavailable. */
  hourly: { fiat: string; granularity: "hourly" | "daily" | "unknown"; points: [number, number][] };
  /**
   * Set when the viewer's currency has no Coingecko price history (29 of 73): every "year" and "since the gift" figure in it is the dollar
   * change at today's rate. Tell no currency story for it (no "held steady", no "weakened"); print `copy` instead.
   */
  converted: { note: string; copy: string } | null;
  /** The year in the viewer's currency against dollars, with the sentence to lead with ("+11.7% in Indian rupee terms vs +7.9% in US dollar terms, because ..."). */
  gap: FiatGap | null;
  ribbon: { values: number[]; bowAt: number; points: [number, number][]; giftIndex: number };
  fetchedAt: number;
  paused: boolean;
  vaultRaw: string | null;
};

const DAY = 86400;

/** The mint's own effective UI multiplier, read from the chain (the constant in the catalogue is only a fallback). */
async function mintMultiplier(mint: string, fallback: number): Promise<number> {
  const st = (await readMints([mint], giftConn(), 60).catch(() => ({}) as Record<string, null>))[mint];
  return st?.multiplier ?? fallback;
}

async function build(meta: GiftMeta, account: GiftAccount | null, fiat: string, sample: boolean, vaultRaw: string | null, paused: boolean): Promise<GiftView> {
  const b = basketById(meta.basket)!;
  const p = PRACTICE[meta.basket];
  const mult = await mintMultiplier(meta.mint, p?.multiplier ?? 1);
  const raw = vaultRaw ?? meta.amountRaw;
  const tokenUi = rawToUi(raw, meta.decimals, mult);
  const book = await getPriceBook();
  // The sample gift's START is the shared baseline's first day (lib/timemachine.ts), so "given on" is the same date as the home page and the
  // time machine. Its value NOW is token amount x the live price, exactly like a real gift, so the headline, the cash-out card and
  // "four homes" (which end on the same two-minute price) agree.
  const bl = sample ? await getBaseline(meta.mirrors, fiat).catch(() => null) : null;
  const pNow = priceIn(book, meta.mirrors, fiat);
  const pNowUsd = priceIn(book, meta.mirrors, "usd");
  // Ribbon: from 180 days before the gift to today, in the viewer's currency.
  const from = meta.createdTs - 180 * DAY;
  const [range, rangeUsd, year, yearUsd, gap] = await Promise.all([
    getRange(meta.mirrors, fiat, from),
    fiat === "usd" ? null : getRange(meta.mirrors, "usd", meta.createdTs - DAY),
    getChart(meta.mirrors, fiat, 365),
    fiat === "usd" ? null : getChart(meta.mirrors, "usd", 365),
    fiatGap(meta.mirrors, fiat).catch(() => null),
  ]);
  const pts = range.points;
  let gi = pts.findIndex((q) => q[0] >= meta.createdTs * 1000);
  if (gi < 0) gi = Math.max(0, pts.length - 1);
  const usdSeries = rangeUsd?.points ?? pts;
  const pAtGift = bl ? bl.startLocal : pts[gi]?.[1] ?? null;
  const uAt = bl ? bl.startUsd : (fiat === "usd" ? pts[gi]?.[1] : usdSeries.find((q) => q[0] >= meta.createdTs * 1000)?.[1]) ?? null;

  const down = lttb(pts, 120);
  const downGi = down.findIndex((q) => q[0] >= meta.createdTs * 1000);

  const valueNow = pNow != null ? tokenUi * pNow : null;
  const ageHours = Math.max(0, (Date.now() / 1000 - meta.createdTs) / 3600);
  const justGiven = !sample && ageHours < 24;
  // Baseline: the dollars the sender put in, stored on the gift, not a daily price bucket. In the viewer's currency it
  // is those dollars at the exchange rate of the gift day (the ratio of the two price series at that moment).
  const fxThen = fiat === "usd" ? 1 : pAtGift && uAt ? pAtGift / uAt : null;
  const fxNow = fiat === "usd" ? 1 : pNow && pNowUsd ? pNow / pNowUsd : null;
  const senderUsd = meta.kind === "single" && meta.usdAtGift > 0 ? meta.usdAtGift : null;
  const seriesFiat = pAtGift != null ? rawToUi(meta.amountRaw, meta.decimals, mult) * pAtGift : null;
  const seriesUsd = uAt != null ? rawToUi(meta.amountRaw, meta.decimals, mult) * uAt : null;
  const thenUsd = senderUsd ?? seriesUsd;
  const thenFiat = senderUsd != null ? (justGiven ? (fxNow != null ? senderUsd * fxNow : null) : fxThen != null ? senderUsd * fxThen : seriesFiat) : seriesFiat;
  const nowUsd = pNowUsd != null ? tokenUi * pNowUsd : null;
  const pctOf = (now: number | null, then: number | null) => (justGiven || now == null || !then ? null : (now / then - 1) * 100);
  const valueAtGift = thenFiat;
  const sinceBlock: GiftView["since"] = {
    fromTs: meta.createdTs,
    justGiven,
    label: justGiven ? "Just given" : `Since ${new Date(meta.createdTs * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`,
    usd: { then: thenUsd, now: nowUsd, pct: pctOf(nowUsd, thenUsd) },
    fiat: { code: fiat, then: thenFiat, now: valueNow, pct: pctOf(valueNow, thenFiat) },
  };
  const mainnet = BASKETS.flatMap((x) => x.candidates).find((c) => c.cgId === meta.mirrors) ?? null;
  const [holders, cash, hour] = await Promise.all([
    mainnet ? holdersOf(mainnet.mint).catch(() => null) : null,
    mainnet && nowUsd && nowUsd > 0
      ? readMints([mainnet.mint]).then((m) => cashOutCost(mainnet.mint, mainnet.decimals, m[mainnet.mint]?.multiplier ?? 1, pNowUsd, nowUsd)).catch(() => null)
      : null,
    hourlyHistory(meta.mirrors, fiat, 7).catch(() => null),
  ]);
  const y0 = year.points[0]?.[1];
  const y0u = yearUsd ? yearUsd.points[0]?.[1] : y0;
  const yearAgo =
    y0 && pNow && valueAtGift
      ? (() => {
          // The shared year figures (lib/tm.ts yearOf, through fiatGap) so every page shows the same percentage.
          const pf = gap?.yearPctFiat ?? (pNow / y0 - 1) * 100;
          const pu = gap?.yearPctUsd ?? (y0u && pNowUsd ? (pNowUsd / y0u - 1) * 100 : null);
          return { value: valueAtGift * (1 + pf / 100), pctFiat: pf, pctUsd: pu };
        })()
      : null;

  let state: GiftState;
  if (!account) state = meta.openSig ? "opened" : meta.cancelSig ? "cancelled" : "gone";
  else if (account.status === "cancelled") state = "cancelled";
  else if (paused) state = "paused";
  else if (vaultRaw === "0" && Number(account.totalIn) > 0) state = "emptied";
  else if (account.unlockTs * 1000 > Date.now()) state = "sealed";
  else if (account.status === "accepted") state = "accepted";
  else state = "ready";
  if (sample) state = "ready";

  return {
    address: meta.address,
    sample,
    state,
    meta,
    account,
    basket: { id: b.id, plain: b.plain, short: b.short, what: b.what, family: b.family },
    fiat,
    fiatSource: "viewer",
    tokenUi,
    valueNow,
    valueAtGift,
    usdNow: pNowUsd != null ? tokenUi * pNowUsd : null,
    pctSinceFiat: sinceBlock.fiat.pct,
    pctSinceUsd: sinceBlock.usd.pct,
    yearAgo,
    justGiven,
    ageHours,
    baseline: senderUsd != null ? "sender" : "series",
    since: sinceBlock,
    token: sample ? { kind: "sample", symbol: meta.symbol, standsInFor: null, standsInForName: null } : practiceByMint(meta.mint) || meta.cluster === "devnet"
      // The vault holds the practice token (pSPY); gifts made before Dec 4 stored the real token's symbol in `symbol`, so name the practice mint's own.
      ? { kind: "practice", symbol: practiceByMint(meta.mint)?.[1].symbol ?? meta.symbol, standsInFor: meta.pricedAs?.symbol ?? mainnet?.symbol ?? null, standsInForName: meta.pricedAs?.name ?? mainnet?.name ?? null, practiceMint: meta.mint, realMint: meta.pricedAs?.mint ?? mainnet?.mint ?? null }
      : { kind: "real", symbol: meta.symbol, standsInFor: null, standsInForName: null },
    heldBy: mainnet && holders ? { count: holders.count, top10Pct: holders.top10Pct, symbol: mainnet.symbol } : null,
    cashOut: mainnet && cash
      ? { symbol: mainnet.symbol, sellUsd: cash.usd, receiveUsd: cash.receiveUsd, receiveFiat: fxNow != null ? cash.receiveUsd * fxNow : null, costPct: cash.costPct, route: cash.route, fetchedAt: cash.fetchedAt }
      : null,
    hourly: { fiat, granularity: hour?.granularity ?? "unknown", points: (hour?.points ?? []).filter((q) => q[0] >= meta.createdTs * 1000 - 3600_000 || ageHours > 168) },
    gap,
    converted: gap?.converted ? { note: gap.converted, copy: CONVERTED_COPY } : null,
    ribbon: {
      values: down.map((q) => q[1]),
      bowAt: downGi < 0 ? down.length - 1 : downGi,
      points: (() => {
        const since = lttb(pts.filter((q) => q[0] >= meta.createdTs * 1000 - 3600_000), 120);
        if (pNow != null) since.push([Date.now(), pNow]);
        return since.length >= 2 ? since : ([[meta.createdTs * 1000, pAtGift ?? pNow ?? 0], [Date.now(), pNow ?? pAtGift ?? 0]] as [number, number][]);
      })(),
      giftIndex: 0,
    },
    fetchedAt: book.fetchedAt,
    paused,
    vaultRaw,
  };
}

/** The sample gift: not on chain. $25 of the S&P 500 "given" 365 days ago, every number live. */
export async function sampleGift(fiat: string): Promise<GiftView> {
  const book = await getPriceBook();
  const bl = await getBaseline("sp500-xstock", "usd").catch(() => null);
  const created = bl ? Math.floor(bl.fromMs / 1000) : Math.floor(Date.now() / 1000 / DAY) * DAY - 365 * DAY;
  const year = await getChart("sp500-xstock", "usd", 365);
  const pThen = bl?.startUsd ?? year.points[0]?.[1] ?? priceIn(book, "sp500-xstock", "usd") ?? 700;
  const p = PRACTICE.sp500;
  const ui = 25 / pThen;
  const raw = (BigInt(Math.floor((ui / (await mintMultiplier(p.mint, p.multiplier))) * 10 ** p.decimals))).toString();
  const meta: GiftMeta = {
    address: "sample", cluster: "devnet", kind: "single", basket: "sp500", symbol: "SPYx", mint: p.mint, program: p.program, decimals: p.decimals,
    mirrors: "sp500-xstock", amountRaw: raw, usdAtGift: 25, createdTs: created, unlockTs: 0, sender: "", recipientCountry: "IN", occasion: "birthday",
    design: 0, protected: false, note: null, receiptHash: "", createSig: "", demo: true,
  };
  return build(meta, null, fiat, true, raw, false);
}

/** When the index has no record (a gift made elsewhere, or a lost write), rebuild what the chain itself says. */
function metaFromChain(address: string, a: GiftAccount): GiftMeta | null {
  const hit = Object.entries(PRACTICE).find(([, p]) => p.mint === a.mint);
  if (!hit) return null; // a mint we don't price: not one of ours
  const [basket, p] = hit;
  return {
    address, cluster: CLUSTER, kind: a.kind, basket, symbol: p.symbol, mint: a.mint, program: a.tokenProgram, decimals: p.decimals, mirrors: p.mirrors,
    amountRaw: a.totalIn, usdAtGift: 0, createdTs: a.createdTs, unlockTs: a.unlockTs, sender: a.sender, recipientCountry: "", occasion: "just-because",
    design: 0, protected: a.passphrase, note: null, receiptHash: a.receiptHash.replace(/^0+$/, ""), createSig: "",
  };
}

/**
 * `auto`: the viewer chose no currency, so the gift shows in the currency of the recipient country the sender
 * picked (stored on the gift); `fiat` (from the viewer's IP) is only the fallback when the gift has no country.
 */
export async function giftView(address: string, fiat: string, auto = false): Promise<GiftView | null> {
  let meta = await store.getGift(address);
  const chain = await readGift(address);
  if (!meta && chain?.account) meta = metaFromChain(address, chain.account);
  if (!meta) return null;
  if (chain && !chain.account) meta = await resolveClosed(meta);
  if (chain && !chain.account) meta = await resolveClosed(meta);
  const account = chain?.account ?? null;
  let vaultRaw: string | null = null;
  let paused = false;
  if (account) {
    vaultRaw = await vaultBalance(address, account.mint, account.tokenProgram);
    const st = (await readMints([account.mint], giftConn(), 30))[account.mint];
    paused = Boolean(st?.paused);
  }
  const useRecipient = auto && !!meta.recipientCountry;
  const shown = useRecipient ? fiatForCountry(meta.recipientCountry) : fiat;
  const v = await build(meta, account, shown, false, vaultRaw, paused);
  v.fiatSource = useRecipient ? "sender-choice" : auto ? "ip" : "viewer";
  return v;
}

export async function potChips(giftAddress: string) {
  return listChips(giftAddress);
}

export type GiftStatus = {
  address: string;
  state: GiftState | "unknown";
  basket: string;
  short: string;
  valueNow: number | null;
  usdAtGift: number;
  createdTs: number;
  unlockTs: number;
  sender: string;
  openedBy: string | null;
  proof: string | null;
  potSlug: string | null;
};

/** A light status for My gifts: chain state + value now, no history calls. */
export async function giftStatus(address: string, fiat: string): Promise<GiftStatus | null> {
  const chain = await readGift(address);
  let meta = await store.getGift(address);
  if (!meta && chain?.account) meta = metaFromChain(address, chain.account);
  if (!meta) return null;
  const account = chain?.account ?? null;
  const b = basketById(meta.basket)!;
  const p = PRACTICE[meta.basket];
  let vaultRaw: string | null = null;
  if (account) vaultRaw = await vaultBalance(address, account.mint, account.tokenProgram);
  const book = await getPriceBook();
  const px = priceIn(book, meta.mirrors, fiat);
  const ui = rawToUi(vaultRaw ?? meta.amountRaw, meta.decimals, await mintMultiplier(meta.mint, p?.multiplier ?? 1));
  let state: GiftStatus["state"];
  if (chain == null) state = "unknown";
  else if (!account) state = meta.openSig ? "opened" : meta.cancelSig ? "cancelled" : "gone";
  else if (account.status === "cancelled") state = "cancelled";
  else if (vaultRaw === "0" && Number(account.totalIn) > 0) state = "emptied";
  else if (account.unlockTs * 1000 > Date.now()) state = "sealed";
  else if (account.status === "accepted") state = "accepted";
  else state = "ready";
  return {
    address, state, basket: b.id, short: b.short,
    valueNow: px != null ? ui * px : null,
    usdAtGift: meta.usdAtGift, createdTs: meta.createdTs, unlockTs: account?.unlockTs ?? meta.unlockTs,
    sender: meta.sender, openedBy: meta.openedBy ?? account?.recipient ?? null,
    proof: meta.openSig ?? meta.cancelSig ?? meta.createSig ?? null, potSlug: meta.potSlug ?? null,
  };
}
