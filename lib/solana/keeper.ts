import "server-only";
import { PublicKey } from "@solana/web3.js";
import { store, type GiftMeta } from "../store";
import { cacheGet, cacheSet } from "../cache";
import { relayer, readGift, vaultBalance, listChips, openAccepted, sendCrank, floorOk } from "./relayer";
import { giftConn, CLUSTER } from "../rpc";
import { PRACTICE } from "../catalogue";
import { ata, createAtaIdempotent, decodeGift, GIFT_SIZE, programId, type GiftAccount, ixCloseChip, ixRefund, ixSweepEmpty, tokenProgramOf } from "./program";
import { withHookAccounts } from "./hooks";
import { mintAllowed } from "./allow";
import { COL, firestoreOn, fsGet, fsInt, fsSet, fsText } from "../store/fs";

// The keeper does the permissionless chores the program leaves to anyone:
//  - open an accepted gift once its date has passed (the recipient does not have to come back),
//  - close a pot's leftover Contribution accounts after it was opened (returns their rent),
//  - refund every guest of a cancelled pot, then close what is left,
//  - sweep a gift whose vault was emptied by the token's issuer.
// One run is bounded (MAX_TX) so it fits a serverless call; it is safe to run as often as you like.
export type KeeperAction = { gift: string; action: string; signature?: string; error?: string };
const MAX_TX = 18;

const PER_RUN = 150; // gifts checked per run; the cursor walks the whole live set across runs

export type KeeperRun = { ts: number; live: number; checked: number; acted: number; errors: number; cursor: string; ms?: number; note?: string };

/** A run older than this means the cron is not reaching us (it fires every 5 minutes). */
export const KEEPER_STALE_MIN = 15;

// The heartbeat lives in Firestore (shared by every instance) and is read straight from there. A per-instance memory or
// /tmp copy would show whatever that one warm instance last saw, which is how it once read 98 minutes old against a 5-minute cron.
async function beat(r: KeeperRun) {
  if (firestoreOn()) await fsSet(COL.meta, "keeper-heartbeat", { ts: r.ts, live: r.live, checked: r.checked, acted: r.acted, errors: r.errors, cursor: r.cursor, ms: r.ms ?? 0, note: r.note ?? "" });
  else await cacheSet("keeper", "last", r);
}

/** A failed run (reported by the cron wrapper or caught in the route). Kept apart from the heartbeat so a failure never makes a stale keeper look fresh. */
export async function recordKeeperFailure(note: string) {
  const n = note.slice(0, 300);
  if (firestoreOn()) await fsSet(COL.meta, "keeper-failure", { ts: Date.now(), note: n });
  else await cacheSet("keeper", "failure", { ts: Date.now(), note: n });
}
export async function lastKeeperFailure(): Promise<{ ts: number; note: string } | null> {
  if (!firestoreOn()) return (await cacheGet<{ ts: number; note: string }>("keeper", "failure"))?.data ?? null;
  const d = await fsGet(COL.meta, "keeper-failure");
  return d ? { ts: fsInt(d, "ts"), note: fsText(d, "note") ?? "" } : null;
}

/** The latest run, for /api/health and /status. */
export async function lastKeeperRun(): Promise<KeeperRun | null> {
  if (!firestoreOn()) return (await cacheGet<KeeperRun>("keeper", "last"))?.data ?? null;
  const d = await fsGet(COL.meta, "keeper-heartbeat");
  if (!d) return null;
  return { ts: fsInt(d, "ts"), live: fsInt(d, "live"), checked: fsInt(d, "checked"), acted: fsInt(d, "acted"), errors: fsInt(d, "errors"), cursor: fsText(d, "cursor") ?? "", ms: fsInt(d, "ms"), note: fsText(d, "note") || undefined };
}

export async function runKeeper(maxTx = MAX_TX): Promise<{ checked: number; live: number; actions: KeeperAction[] }> {
  const t0 = Date.now();
  const actions: KeeperAction[] = [];
  // Every gift not yet finished on chain, any age, in address order, one page per run, picking up where the last run stopped.
  const cursor = (await cacheGet<{ at: string }>("keeper", "cursor", 1))?.data.at ?? "";
  const liveCount = (await store.countLive().catch(() => null)) ?? 0;
  let batch = await store.listLiveGifts(PER_RUN, cursor || undefined);
  if (batch.length < PER_RUN) {
    // Reached the end of the list: wrap around to the start for the rest of this run.
    const seen = new Set(batch.map((g) => g.address));
    batch = [...batch, ...(await store.listLiveGifts(PER_RUN - batch.length)).filter((g) => !seen.has(g.address))];
  }
  let sent = 0;
  const log = async (gift: string, action: string, f: () => Promise<string>) => {
    if (sent >= maxTx) return;
    sent++;
    try { actions.push({ gift, action, signature: await f() }); } catch (e) { actions.push({ gift, action, error: e instanceof Error ? e.message.slice(0, 160) : "failed" }); }
  };
  if (!(await floorOk("open"))) {
    await beat({ ts: Date.now(), live: liveCount, checked: 0, acted: 0, errors: 1, cursor, ms: Date.now() - t0, note: "relayer below its floor" }).catch(() => {});
    return { checked: 0, live: liveCount, actions: [{ gift: "", action: "skipped", error: "relayer below its floor" }] };
  }

  // A small pool reads gifts side by side, and nothing new starts after 40 s, so one run always ends inside the function limit.
  // One batched RPC read for the whole batch (the public devnet node rate-limits many small calls), then work only where there is work.
  const chainOf = new Map<string, { account: GiftAccount | null; lamports: number } | null>();
  try {
    for (let i = 0; i < batch.length; i += 100) {
      const part = batch.slice(i, i + 100);
      const infos = await giftConn().getMultipleAccountsInfo(part.map((g) => new PublicKey(g.address)), "confirmed");
      part.forEach((g, k) => {
        const acc = infos[k];
        chainOf.set(g.address, !acc ? { account: null, lamports: 0 } : acc.owner.equals(programId()) ? { account: decodeGift(acc.data), lamports: acc.lamports } : null);
      });
    }
  } catch { /* fall back to one read per gift inside crankGift */ }
  let checked = 0, next = 0, lastDone = cursor;
  const started = Date.now();
  const worker = async () => {
    while (next < batch.length && sent < maxTx && Date.now() - started < 40_000) {
      const meta = batch[next++];
      await crankGift(meta, log, chainOf.get(meta.address));
      checked++;
      lastDone = meta.address;
    }
  };
  await Promise.all(Array.from({ length: 3 }, worker));
  await cacheSet("keeper", "cursor", { at: batch[Math.max(0, Math.min(next, batch.length) - 1)]?.address ?? lastDone });
  let note: string | undefined;
  try { const r = await reconcileOrphans(); if (r && r.adopted) note = `adopted ${r.adopted} gifts that had no record`; } catch { /* hourly, best effort */ }
  await beat({ ts: Date.now(), live: liveCount, note, checked, acted: actions.filter((x) => x.signature).length, errors: actions.filter((x) => x.error).length, cursor: lastDone, ms: Date.now() - t0 });
  return { checked, live: liveCount, actions };
}

/**
 * Chain is the truth, the store is an index. Once an hour, list every Gift account the program owns and adopt any the store has no
 * record of (a write that was lost between the relay and the index), so the keeper watches it and the counts are honest.
 */
export async function reconcileOrphans(force = false): Promise<{ onChain: number; adopted: number } | null> {
  const last = (await cacheGet<{ at: number }>("keeper", "reconcile", 1))?.data.at ?? 0;
  if (!force && Date.now() - last < 3600_000) return null;
  const accs = await giftConn().getProgramAccounts(programId(), { commitment: "confirmed", filters: [{ dataSize: GIFT_SIZE }] });
  let adopted = 0;
  for (const a of accs) {
    const address = a.pubkey.toBase58();
    if (await store.getGift(address)) continue;
    const g = decodeGift(a.account.data);
    const basket = Object.entries(PRACTICE).find(([, p]) => p.mint === g.mint);
    if (!basket) continue; // not one of our mints: leave it alone
    const [id, p] = basket;
    await store.putGift({
      address, cluster: CLUSTER, kind: g.kind, basket: id, symbol: p.symbol, mint: g.mint, program: g.tokenProgram, decimals: p.decimals, mirrors: p.mirrors,
      amountRaw: g.totalIn, usdAtGift: 0, createdTs: g.createdTs, unlockTs: g.unlockTs, sender: g.sender, recipientCountry: "IN", occasion: "just-because", design: 0,
      protected: g.passphrase, note: null, receiptHash: g.receiptHash, createSig: "", reconciled: true,
    });
    adopted++;
  }
  await cacheSet("keeper", "reconcile", { at: Date.now() });
  return { onChain: accs.length, adopted };
}

type Log = (gift: string, action: string, f: () => Promise<string>) => Promise<void>;

/** One gift's chores. */
export async function crankGift(meta: GiftMeta, log: Log, preloaded?: { account: GiftAccount | null; lamports: number } | null) {
    const chain = preloaded ?? (await readGift(meta.address));
    if (!chain) return; // network hiccup: try next run
    const a = chain.account;
    const giftKey = new PublicKey(meta.address);

    if (!a) {
      // Gone (opened or cancelled). A pot may have Contributions left behind.
      if (meta.kind === "pot") {
        const chips = await listChips(meta.address);
        if (chips == null) return; // couldn't list them: look again next run
        for (const c of chips) {
          await log(meta.address, `close_chip ${c.contributor.slice(0, 4)}`, () => sendCrank([ixCloseChip({ gift: giftKey, contributor: new PublicKey(c.contributor), rentPayer: new PublicKey(c.rentPayer) })]));
        }
        if (chips.length) return; // closed this run (or the per-run limit hit): confirm it is empty next run
      }
      // Gone from chain with nothing left to clean up. Not for the first few minutes, so a node that hasn't seen a new gift yet can't retire it.
      if (Date.now() / 1000 - meta.createdTs > 600) await store.markGiftDone(meta.address).catch(() => {});
      return;
    }

    // Only sponsored mints: the fee wallet pays rent and fees for every crank.
    if (!mintAllowed(a.mint)) return;

    if (a.status === "accepted" && a.unlockTs * 1000 <= Date.now()) {
      await log(meta.address, "open accepted", async () => {
        let sig: string;
        try {
          sig = await openAccepted({ giftAddress: meta.address, gift: a });
        } catch (e) {
          // A slow node can leave a landed transaction unconfirmed in our window. The record is only ever shown once the gift is gone from chain,
          // and a proof compares its signature with the opening transaction, so naming the one we sent is safe.
          const sent = (e as { signature?: string }).signature;
          if (sent) await cacheSet("keeper-open", meta.address, { sig: sent, at: Date.now(), confirmedByKeeper: false }).catch(() => {});
          throw e;
        }
        // Written by the keeper only (the release route does not), so a proof can tell who opened a gift.
        await cacheSet("keeper-open", meta.address, { sig, at: Date.now() }).catch(() => {});
        return sig;
      });
      return;
    }

    const mint = new PublicKey(a.mint);
    const tp = tokenProgramOf(a.tokenProgram);
    if (a.status === "cancelled" && a.kind === "pot") {
      const chips = (await listChips(meta.address)) ?? [];
      const todo = chips.filter((c) => !c.refunded);
      for (const c of todo) {
        // A guest's token account is usually empty after their chip-in and wallets offer to close it; recreate it (idempotent) so the refund can't get stuck.
        await log(meta.address, `refund ${c.contributor.slice(0, 4)}`, async () => sendCrank([createAtaIdempotent(relayer().publicKey, new PublicKey(c.contributor), mint, tp), await withHookAccounts(ixRefund({ gift: giftKey, contributor: new PublicKey(c.contributor), mint, tokenProgram: tp, rentPayer: new PublicKey(a.rentPayer) }), { mint: a.mint, vault: ata(giftKey, mint, tp), destination: ata(new PublicKey(c.contributor), mint, tp), authority: giftKey, amount: BigInt(c.amountIn) })]));
      }
      return;
    }

    if (Number(a.totalIn) > 0) {
      const v = await vaultBalance(meta.address, a.mint, a.tokenProgram);
      if (v === "0") await log(meta.address, "sweep emptied gift", () => sendCrank([ixSweepEmpty({ gift: giftKey, mint, tokenProgram: tp, rentPayer: new PublicKey(a.rentPayer) })]));
    }
}

/** Runs the chores for one gift now (used right after an organiser cancels a pot). */
export async function crankByAddress(address: string): Promise<KeeperAction[]> {
  const meta = await store.getGift(address);
  const out: KeeperAction[] = [];
  if (!meta) return out;
  await crankGift(meta, async (gift, action, f) => {
    try { out.push({ gift, action, signature: await f() }); } catch (e) { out.push({ gift, action, error: e instanceof Error ? e.message.slice(0, 160) : "failed" }); }
  });
  return out;
}
