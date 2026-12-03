import "server-only";
import { Connection, PublicKey } from "@solana/web3.js";
import { cacheGet, cacheSet } from "./cache";
import { scaledUiFromParsed, effectiveMultiplier, type ScaledUi } from "./amount";

export const CLUSTER = (process.env.SOLANA_CLUSTER || "devnet") as "devnet" | "mainnet-beta";
const MAINNET_RPC = process.env.SOLANA_RPC_MAINNET || "https://api.mainnet-beta.solana.com";
const DEVNET_RPC = process.env.SOLANA_RPC_DEVNET || "https://api.devnet.solana.com";

let mainnet: Connection | null = null;
let devnet: Connection | null = null;
/** Mainnet is read-only in this build: mint state, never a transaction. */
export const mainnetConn = () => (mainnet ??= new Connection(MAINNET_RPC, "confirmed"));
/** The cluster gifts live on (devnet until the mainnet switch). */
export const giftConn = () => (CLUSTER === "devnet" ? (devnet ??= new Connection(DEVNET_RPC, "confirmed")) : mainnetConn());

export type MintState = {
  mint: string; owner: string; decimals: number; supply: string;
  mintAuthority: string | null; freezeAuthority: string | null;
  extensions: string[]; scaledUi: ScaledUi | null; multiplier: number;
  paused: boolean; permanentDelegate: string | null; transferFeeBps: number | null; transferHookProgram: string | null;
  fetchedAt: number;
};

type ParsedExt = { extension: string; state: Record<string, unknown> };

export function parseMint(mint: string, owner: string, parsed: { info: Record<string, unknown> }): MintState {
  const info = parsed.info as { decimals: number; supply: string; mintAuthority: string | null; freezeAuthority: string | null; extensions?: ParsedExt[] };
  const exts = info.extensions ?? [];
  const get = (n: string) => exts.find((e) => e.extension === n)?.state;
  const scaled = scaledUiFromParsed(parsed);
  const fee = get("transferFeeConfig") as { newerTransferFee?: { transferFeeBasisPoints: number; epoch: number }; olderTransferFee?: { transferFeeBasisPoints: number } } | undefined;
  return {
    mint, owner, decimals: info.decimals, supply: info.supply,
    mintAuthority: info.mintAuthority, freezeAuthority: info.freezeAuthority,
    extensions: exts.map((e) => e.extension),
    scaledUi: scaled, multiplier: effectiveMultiplier(scaled),
    paused: Boolean((get("pausableConfig") as { paused?: boolean } | undefined)?.paused),
    permanentDelegate: ((get("permanentDelegate") as { delegate?: string } | undefined)?.delegate) ?? null,
    transferFeeBps: fee ? (fee.newerTransferFee?.transferFeeBasisPoints ?? fee.olderTransferFee?.transferFeeBasisPoints ?? 0) : null,
    transferHookProgram: ((get("transferHook") as { programId?: string | null } | undefined)?.programId) ?? null,
    fetchedAt: Date.now(),
  };
}

/** Reads mints (jsonParsed) in one getMultipleAccounts call. Cached 10 min. */
export async function readMints(mints: string[], conn: Connection = mainnetConn(), ttlSec = 600): Promise<Record<string, MintState | null>> {
  const ns = conn === mainnetConn() ? "mint-main" : "mint-dev";
  const out: Record<string, MintState | null> = {};
  const todo: string[] = [];
  for (const m of mints) {
    const hit = await cacheGet<MintState | null>(ns, m, ttlSec * 1000);
    if (hit && Date.now() - hit.fetchedAt < ttlSec * 1000) out[m] = hit.data;
    else todo.push(m);
  }
  for (let i = 0; i < todo.length; i += 100) {
    const chunk = todo.slice(i, i + 100);
    try {
      const res = await conn.getMultipleParsedAccounts(chunk.map((m) => new PublicKey(m)));
      for (const [j, acc] of res.value.entries()) {
        const m = chunk[j];
        const raw = acc?.data as unknown;
        const data = raw && !(raw instanceof Buffer) ? (raw as { parsed?: { type: string; info: Record<string, unknown> } }) : null;
        const st = acc && data?.parsed?.type === "mint" ? parseMint(m, acc.owner.toBase58(), data.parsed) : null;
        out[m] = st;
        await cacheSet(ns, m, st);
      }
    } catch {
      for (const m of chunk) out[m] = (await cacheGet<MintState | null>(ns, m))?.data ?? null;
    }
  }
  return out;
}
