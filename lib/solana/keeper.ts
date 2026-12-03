import "server-only";
import { PublicKey } from "@solana/web3.js";
import { store, type GiftMeta } from "../store";
import { readGift, vaultBalance, listChips, openAccepted, sendCrank, floorOk } from "./relayer";
import { ata, ixCloseChip, ixRefund, ixSweepEmpty, tokenProgramOf } from "./program";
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

export async function runKeeper(maxTx = MAX_TX): Promise<{ checked: number; actions: KeeperAction[] }> {
  const actions: KeeperAction[] = [];
  const gifts = await store.listGifts({ limit: 200 });
  let sent = 0;
  const log = async (gift: string, action: string, f: () => Promise<string>) => {
    if (sent >= maxTx) return;
    sent++;
    try { actions.push({ gift, action, signature: await f() }); } catch (e) { actions.push({ gift, action, error: e instanceof Error ? e.message.slice(0, 160) : "failed" }); }
  };
  if (!(await floorOk("open"))) return { checked: 0, actions: [{ gift: "", action: "skipped", error: "relayer below its floor" }] };

  for (const meta of gifts) {
    if (sent >= maxTx) break;
    await crankGift(meta, log);
  }
  return { checked: gifts.length, actions };
}

type Log = (gift: string, action: string, f: () => Promise<string>) => Promise<void>;

/** One gift's chores. */
export async function crankGift(meta: GiftMeta, log: Log) {
    const chain = await readGift(meta.address);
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
      await log(meta.address, "open accepted", () => openAccepted({ giftAddress: meta.address, gift: a }));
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
