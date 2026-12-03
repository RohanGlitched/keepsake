import "server-only";
import { basketById, PRACTICE, type AssetFamily } from "./catalogue";
import { getChart, getPriceBook, getRange, lttb, priceIn } from "./market";
import { rawToUi } from "./amount";
import { readGift, vaultBalance, listChips } from "./solana/relayer";
import { store, type GiftMeta } from "./store";
import type { GiftAccount } from "./solana/program";
import { readMints, giftConn, CLUSTER } from "./rpc";
import { resolveClosed } from "./closed";
import { fiatGap, type FiatGap } from "./cgdata";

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
  tokenUi: number;
  valueNow: number | null;
  valueAtGift: number | null;
  usdNow: number | null;
  pctSinceFiat: number | null;
  pctSinceUsd: number | null;
  yearAgo: { value: number; pctFiat: number; pctUsd: number | null } | null;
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
  const pAtGift = pts[gi]?.[1] ?? null;
  const usdSeries = rangeUsd?.points ?? pts;
  const uAt = (fiat === "usd" ? pts[gi]?.[1] : usdSeries.find((q) => q[0] >= meta.createdTs * 1000)?.[1]) ?? null;

  const down = lttb(pts, 120);
  const downGi = down.findIndex((q) => q[0] >= meta.createdTs * 1000);

  const valueNow = pNow != null ? tokenUi * pNow : null;
  const valueAtGift = pAtGift != null ? rawToUi(meta.amountRaw, meta.decimals, mult) * pAtGift : null;
  const y0 = year.points[0]?.[1];
  const y0u = yearUsd ? yearUsd.points[0]?.[1] : y0;
  const yearAgo =
    y0 && pNow && valueAtGift
      ? { value: valueAtGift * (pNow / y0), pctFiat: (pNow / y0 - 1) * 100, pctUsd: y0u && pNowUsd ? (pNowUsd / y0u - 1) * 100 : null }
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
    tokenUi,
    valueNow,
    valueAtGift,
    usdNow: pNowUsd != null ? tokenUi * pNowUsd : null,
    pctSinceFiat: pNow && pAtGift ? (pNow / pAtGift - 1) * 100 : null,
    pctSinceUsd: pNowUsd && uAt ? (pNowUsd / uAt - 1) * 100 : null,
    yearAgo,
    gap,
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
  const created = Math.floor(Date.now() / 1000 / DAY) * DAY - 365 * DAY;
  const year = await getChart("sp500-xstock", "usd", 365);
  const pThen = year.points[0]?.[1] ?? priceIn(book, "sp500-xstock", "usd") ?? 700;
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

export async function giftView(address: string, fiat: string): Promise<GiftView | null> {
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
  return build(meta, account, fiat, false, vaultRaw, paused);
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
