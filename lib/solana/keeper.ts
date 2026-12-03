import "server-only";
import { PublicKey } from "@solana/web3.js";
import { store, type GiftMeta } from "../store";
import { cacheGet, cacheSet } from "../cache";
import { readGift, vaultBalance, listChips, openAccepted, sendCrank, floorOk } from "./relayer";
import { giftConn } from "../rpc";
import { ata, decodeGift, programId, type GiftAccount, ixCloseChip, ixRefund, ixSweepEmpty, tokenProgramOf } from "./program";
import { withHookAccounts } from "./hooks";
import { mintAllowed } from "./allow";

// The keeper does the permissionless chores the program leaves to anyone:
//  - open an accepted gift once its date has passed (the recipient does not have to come back),
//  - close a pot's leftover Contribution accounts after it was opened (returns their rent),
//  - refund every guest of a cancelled pot, then close what is left,
//  - sweep a gift whose vault was emptied by the token's issuer.
// One run is bounded (MAX_TX) so it fits a serverless call; it is safe to run as often as you like.
export type KeeperAction = { gift: string; action: string; signature?: string; error?: string };
const MAX_TX = 18;

const PER_RUN = 150; // gifts checked per run; the cursor walks the whole live set across runs

export type KeeperRun = { ts: number; live: number; checked: number; acted: number; errors: number; cursor: string };

/** The latest run, for /api/health and /status. */
export async function lastKeeperRun(): Promise<KeeperRun | null> {
  return (await cacheGet<KeeperRun>("keeper", "last"))?.data ?? null;
}

export async function runKeeper(maxTx = MAX_TX): Promise<{ checked: number; live: number; actions: KeeperAction[] }> {
  const actions: KeeperAction[] = [];
  // Every gift not yet finished on chain, any age (not "the newest 200"), walked from where the last run stopped.
  const live = (await store.listLiveGifts(1000)).sort((x, y) => (x.address < y.address ? -1 : 1));
  const cursor = (await cacheGet<{ at: string }>("keeper", "cursor"))?.data.at ?? "";
  const start = Math.max(0, live.findIndex((g) => g.address > cursor));
  const batch = live.length ? Array.from({ length: Math.min(PER_RUN, live.length) }, (_, i) => live[(start + i) % live.length]) : [];
  let sent = 0;
  const log = async (gift: string, action: string, f: () => Promise<string>) => {
    if (sent >= maxTx) return;
    sent++;
    try { actions.push({ gift, action, signature: await f() }); } catch (e) { actions.push({ gift, action, error: e instanceof Error ? e.message.slice(0, 160) : "failed" }); }
  };
  if (!(await floorOk("open"))) return { checked: 0, live: live.length, actions: [{ gift: "", action: "skipped", error: "relayer below its floor" }] };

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
  await cacheSet("keeper", "last", { ts: Date.now(), live: live.length, checked, acted: actions.filter((x) => x.signature).length, errors: actions.filter((x) => x.error).length, cursor: lastDone } satisfies KeeperRun);
  return { checked, live: live.length, actions };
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
        for (const c of chips ?? []) {
          await log(meta.address, `close_chip ${c.contributor.slice(0, 4)}`, () => sendCrank([ixCloseChip({ gift: giftKey, contributor: new PublicKey(c.contributor), rentPayer: new PublicKey(c.rentPayer) })]));
        }
      }
      return;
    }

    // Only sponsored mints: the fee wallet pays rent and fees for every crank.
    if (!mintAllowed(a.mint)) return;

    if (a.status === "accepted" && a.unlockTs * 1000 <= Date.now()) {
      await log(meta.address, "open accepted", async () => {
        const sig = await openAccepted({ giftAddress: meta.address, gift: a });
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
        await log(meta.address, `refund ${c.contributor.slice(0, 4)}`, async () => sendCrank([await withHookAccounts(ixRefund({ gift: giftKey, contributor: new PublicKey(c.contributor), mint, tokenProgram: tp, rentPayer: new PublicKey(a.rentPayer) }), { mint: a.mint, vault: ata(giftKey, mint, tp), destination: ata(new PublicKey(c.contributor), mint, tp), authority: giftKey, amount: BigInt(c.amountIn) })]));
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
