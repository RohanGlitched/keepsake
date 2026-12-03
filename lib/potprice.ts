import "server-only";
import { PRACTICE } from "./catalogue";
import { store } from "./store";
import { giftConn, readMints } from "./rpc";

/**
 * How to price a pot: by the token the pot's pick chose (its Coingecko id, stored on the gift when it was
 * built, the same `pricedAs` that send/build records), and with the mint's real on-chain UI multiplier.
 * The catalogue's `mirrors` and `multiplier` are only the fallback for a pot that has no stored gift record.
 */
export async function potPricing(pot: { basket: string; gift: string }) {
  const p = PRACTICE[pot.basket];
  const [meta, st] = await Promise.all([
    store.getGift(pot.gift).catch(() => null),
    readMints([p.mint], giftConn(), 300).then((m) => m[p.mint]).catch(() => null),
  ]);
  return { p, mirrors: meta?.mirrors || p.mirrors, multiplier: st?.multiplier ?? p.multiplier };
}
