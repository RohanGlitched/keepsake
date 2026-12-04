// Browser-side checks: everything here talks to a public devnet RPC straight from the visitor's browser,
// never to Keepsake's server (the receipt JSON is the one exception, and its hash is recomputed here).
// Layout source of truth: program/src/state.rs (gift module). Same decoding as lib/solana/program.ts decodeGift.
import { PublicKey } from "@solana/web3.js";

export const DEVNET_RPC = "https://api.devnet.solana.com";
export const PROGRAM_ID = "75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV";
export const SQUADS_VAULT = "8LzguoJGTbNqY4dajvYucsDzUqvJkadByRzdgrK77pEH";
const LOADER = "BPFLoaderUpgradeab1e11111111111111111111111";
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const GIFT_LEN = 232;
const STATUS = ["open", "accepted", "opened", "cancelled", "emptied"] as const;

export type Escrow = {
  kind: "single" | "pot"; status: (typeof STATUS)[number] | "unknown"; flags: number; tokenProgram: "token" | "token-2022";
  claimKey: string; sender: string; mint: string; recipient: string | null;
  unlockTs: number; createdTs: number; totalIn: bigint; contributors: number; receiptHash: string | null;
};

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** Decode a 232-byte gift account (state.rs `gift` offsets). Returns null if the length or discriminator is wrong. */
export function decodeEscrow(data: Uint8Array): Escrow | null {
  if (data.length !== GIFT_LEN || data[0] !== 1) return null;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const key = (o: number) => new PublicKey(data.subarray(o, o + 32)).toBase58();
  const recipient = key(104);
  const rh = hex(data.subarray(200, 232));
  return {
    kind: data[3] === 0 ? "single" : "pot",
    status: STATUS[data[4]] ?? "unknown",
    flags: data[5],
    tokenProgram: data[6] === 0 ? "token" : "token-2022",
    claimKey: key(8), sender: key(40), mint: key(72),
    recipient: recipient === "11111111111111111111111111111111" ? null : recipient,
    unlockTs: Number(dv.getBigInt64(168, true)), createdTs: Number(dv.getBigInt64(176, true)),
    totalIn: dv.getBigUint64(184, true), contributors: dv.getUint32(192, true),
    receiptHash: /^0+$/.test(rh) ? null : rh,
  };
}

/** Upgrade authority from the program account and its programdata account (BPF upgradeable loader layouts). */
export function decodeProgramPointer(data: Uint8Array): string | null {
  if (data.length < 36 || new DataView(data.buffer, data.byteOffset).getUint32(0, true) !== 2) return null;
  return new PublicKey(data.subarray(4, 36)).toBase58();
}
export function decodeUpgradeAuthority(data: Uint8Array): string | null | undefined {
  // 4 enum + 8 slot + 1 option + 32 key. undefined = unreadable, null = no authority (immutable).
  if (data.length < 13 || new DataView(data.buffer, data.byteOffset).getUint32(0, true) !== 3) return undefined;
  if (data[12] === 0) return null;
  if (data.length < 45) return undefined;
  return new PublicKey(data.subarray(13, 45)).toBase58();
}

export class RpcError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let rpcId = 1;
/** JSON-RPC over fetch with up to 4 tries on 429 / 5xx, backing off 0.7 s, 1.4 s, 2.8 s. */
export async function rpc<T>(method: string, params: unknown[], endpoint = DEVNET_RPC): Promise<T> {
  let last = "";
  for (let i = 0; i < 4; i++) {
    if (i) await sleep(700 * 2 ** (i - 1));
    let res: Response;
    try {
      res = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: rpcId++, method, params }) });
    } catch {
      last = "The devnet node couldn't be reached.";
      continue;
    }
    if (res.status === 429 || res.status >= 500) { last = res.status === 429 ? "The public devnet node is rate-limiting this browser right now." : "The public devnet node had a hiccup."; continue; }
    const j = (await res.json().catch(() => null)) as { result?: T; error?: { code?: number; message: string } } | null;
    if (!j) { last = "The devnet node sent something unreadable."; continue; }
    if (j.error) {
      if (j.error.code === 429) { last = "The public devnet node is rate-limiting this browser right now."; continue; }
      throw new RpcError(j.error.message);
    }
    return j.result as T;
  }
  throw new RpcError(`${last} Wait a few seconds and press Check again.`);
}

type AccountValue = { lamports: number; owner: string; data: [string, string]; executable: boolean } | null;
function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function getAccount(addr: string, slice?: { offset: number; length: number }) {
  const cfg: Record<string, unknown> = { encoding: "base64", commitment: "confirmed" };
  if (slice) cfg.dataSlice = slice;
  const r = await rpc<{ value: AccountValue }>("getAccountInfo", [addr, cfg]);
  return r.value ? { owner: r.value.owner, lamports: r.value.lamports, data: b64(r.value.data[0]) } : null;
}

export async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return hex(new Uint8Array(d));
}

export const explorerUrl = (kind: "address" | "tx", id: string) => `https://explorer.solana.com/${kind}/${id}?cluster=devnet`;
export const isAddress = (s: string) => { try { return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s) && new PublicKey(s).toBytes().length === 32; } catch { return false; } };
export const isHash = (s: string) => /^[0-9a-f]{64}$/i.test(s);

/** Accepts an address, a gift or pot link (…/g/<address>, …/pot/<address>), or a 64-hex receipt hash (or a /r/<hash> link). */
export function parseTarget(input: string): { address?: string; receiptHash?: string } | null {
  const t = input.trim();
  if (!t) return null;
  if (isHash(t)) return { receiptHash: t.toLowerCase() };
  if (isAddress(t)) return { address: t };
  const parts = t.split(/[/?#]/).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i].replace(/\.json$/, "");
    if (isHash(p) && parts[i - 1] === "r") return { receiptHash: p.toLowerCase() };
    if (isAddress(p) && ["g", "pot", "card"].includes(parts[i - 1])) return { address: p };
  }
  return null;
}

export type Row = { id: string; label: string; state: "pass" | "fail" | "warn" | "skip"; detail: string; href?: string };
export type TxLink = { signature: string; when: number | null; failed: boolean; href: string };
export type VerifyResult = {
  rows: Row[]; escrow: Escrow | null; address?: string; vault?: string; txs: TxLink[];
  receiptHash?: string; upgradeAuthority?: string | null;
};

const short = (s: string) => `${s.slice(0, 4)}…${s.slice(-4)}`;
const when = (ts: number) => new Date(ts * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";

async function ataOf(owner: string, mint: string, tokenProgram: string) {
  return PublicKey.findProgramAddressSync([new PublicKey(owner).toBytes(), new PublicKey(tokenProgram).toBytes(), new PublicKey(mint).toBytes()], new PublicKey(ATA_PROGRAM))[0].toBase58();
}

export async function verifyAuthority(): Promise<{ row: Row; authority: string | null | undefined }> {
  try {
    const prog = await getAccount(PROGRAM_ID, { offset: 0, length: 36 });
    if (!prog || prog.owner !== LOADER) return { authority: undefined, row: { id: "upgrade", label: "Who can change the program", state: "fail", detail: "The program account isn't an upgradeable program on devnet." } };
    const pd = decodeProgramPointer(prog.data);
    if (!pd) return { authority: undefined, row: { id: "upgrade", label: "Who can change the program", state: "fail", detail: "Couldn't read the program's data account." } };
    const data = await getAccount(pd, { offset: 0, length: 45 });
    const auth = data ? decodeUpgradeAuthority(data.data) : undefined;
    if (auth === undefined) return { authority: undefined, row: { id: "upgrade", label: "Who can change the program", state: "fail", detail: "Couldn't read the upgrade authority." } };
    if (auth === SQUADS_VAULT) return { authority: auth, row: { id: "upgrade", label: "Who can change the program", state: "pass", detail: `Only the Squads multisig vault ${short(auth)} can upgrade it, so one key alone can't.`, href: explorerUrl("address", auth) } };
    return { authority: auth, row: { id: "upgrade", label: "Who can change the program", state: "fail", detail: auth ? `The upgrade authority is ${short(auth)}, not the Squads vault ${short(SQUADS_VAULT)}.` : "The program is immutable (no upgrade authority).", href: auth ? explorerUrl("address", auth) : undefined } };
  } catch (e) {
    return { authority: undefined, row: { id: "upgrade", label: "Who can change the program", state: "warn", detail: e instanceof Error ? e.message : "Couldn't check." } };
  }
}

export async function verifyReceipt(hash: string, onChain: string | null, origin = ""): Promise<Row> {
  const label = "Receipt hash";
  try {
    const res = await fetch(`${origin}/api/receipt/${hash}`);
    if (!res.ok) return { id: "receipt", label, state: "fail", detail: res.status === 404 ? "No receipt is published under that hash." : "The receipt couldn't be fetched." };
    const text = await res.text();
    const mine = await sha256Hex(JSON.stringify(JSON.parse(text)));
    if (mine !== hash) return { id: "receipt", label, state: "fail", detail: `Recomputed ${short(mine)}, expected ${short(hash)}. The receipt doesn't match its hash.`, href: `/r/${hash}` };
    if (onChain && onChain !== hash) return { id: "receipt", label, state: "fail", detail: `The receipt matches its own hash, but the gift account records ${short(onChain)}.`, href: `/r/${hash}` };
    return { id: "receipt", label, state: "pass", detail: `Recomputed in your browser: SHA-256 of the receipt is ${short(mine)}${onChain ? ", the same value written into the gift account on chain" : ""}.`, href: `/r/${hash}` };
  } catch {
    return { id: "receipt", label, state: "fail", detail: "The receipt couldn't be read as JSON." };
  }
}

/** Run every check. `onRow` is called as each finishes so the card can fill in progressively. */
export async function verifyGift(a: { address?: string; receiptHash?: string; origin?: string }, onRow?: (r: Row) => void): Promise<VerifyResult> {
  const rows: Row[] = [];
  const push = (r: Row) => { rows.push(r); onRow?.(r); };
  const res: VerifyResult = { rows, escrow: null, address: a.address, txs: [], receiptHash: a.receiptHash };
  const authorityP = verifyAuthority();
  let onChainHash: string | null = null;

  if (a.address) {
    let acc: Awaited<ReturnType<typeof getAccount>> = null;
    let readErr = "";
    try { acc = await getAccount(a.address); } catch (e) { readErr = e instanceof Error ? e.message : "Couldn't read the account."; }
    const href = explorerUrl("address", a.address);
    if (readErr) {
      push({ id: "owner", label: "Account is owned by Keepsake", state: "warn", detail: readErr, href });
    } else if (!acc) {
      push({ id: "owner", label: "Account is owned by Keepsake", state: "warn", detail: "No account at this address now. A gift account is closed once it is opened or cancelled, so this can be a finished gift. The transactions below still show what happened.", href });
    } else if (acc.owner !== PROGRAM_ID) {
      push({ id: "owner", label: "Account is owned by Keepsake", state: "fail", detail: `Owned by ${short(acc.owner)}, not the Keepsake program ${short(PROGRAM_ID)}.`, href });
    } else {
      push({ id: "owner", label: "Account is owned by Keepsake", state: "pass", detail: `Owner is the Keepsake program ${short(PROGRAM_ID)}.`, href });
      const e = decodeEscrow(acc.data);
      res.escrow = e;
      if (!e) {
        push({ id: "fields", label: "Escrow fields", state: "fail", detail: `Expected a ${GIFT_LEN}-byte gift account, found ${acc.data.length} bytes.` });
      } else {
        onChainHash = e.receiptHash;
        const unlock = e.unlockTs > 0 ? `unlocks ${when(e.unlockTs)}` : "no unlock date";
        push({ id: "fields", label: "Escrow fields", state: "pass", detail: `${e.totalIn.toString()} raw units of mint ${short(e.mint)} (${e.tokenProgram}), ${unlock}, state ${e.status}${e.kind === "pot" ? `, ${e.contributors} chip-ins` : ""}.` });
        const tp = e.tokenProgram === "token" ? TOKEN : TOKEN_2022;
        try {
          const vault = await ataOf(a.address, e.mint, tp);
          res.vault = vault;
          const bal = await rpc<{ value: { amount: string; uiAmountString: string } }>("getTokenAccountBalance", [vault, { commitment: "confirmed" }]).catch((err) => {
            if (err instanceof RpcError && /could not find|invalid param/i.test(err.message)) return null;
            throw err;
          });
          if (!bal) push({ id: "vault", label: "Vault token balance", state: e.status === "open" || e.status === "accepted" ? "fail" : "warn", detail: "No vault token account found for this gift.", href: explorerUrl("address", vault) });
          else {
            const held = BigInt(bal.value.amount);
            const holdsAll = held === e.totalIn;
            push({ id: "vault", label: "Vault token balance", state: held > 0n || e.status === "emptied" ? "pass" : "warn", detail: `The vault ${short(vault)} holds ${bal.value.uiAmountString} (${bal.value.amount} raw)${holdsAll ? ", exactly what the account says came in" : e.kind === "pot" ? ", read from its own token account" : `, while the account says ${e.totalIn.toString()} raw came in`}.`, href: explorerUrl("address", vault) });
          }
        } catch (err) {
          push({ id: "vault", label: "Vault token balance", state: "warn", detail: err instanceof Error ? err.message : "Couldn't read the vault." });
        }
      }
    }
    try {
      const sigs = await rpc<{ signature: string; blockTime: number | null; err: unknown }[]>("getSignaturesForAddress", [a.address, { limit: 5, commitment: "confirmed" }]);
      res.txs = sigs.map((s) => ({ signature: s.signature, when: s.blockTime, failed: s.err != null, href: explorerUrl("tx", s.signature) }));
    } catch { /* the explorer link on the account row still works */ }
  }

  const hash = a.receiptHash ?? onChainHash ?? undefined;
  res.receiptHash = hash;
  if (hash) push(await verifyReceipt(hash, onChainHash, a.origin ?? ""));
  else if (a.address) push({ id: "receipt", label: "Receipt hash", state: "skip", detail: "This gift has no receipt hash recorded (it was not picked through a receipt)." });

  const u = await authorityP;
  res.upgradeAuthority = u.authority;
  push(u.row);
  return res;
}

export function summary(rows: Row[]): { tone: "ok" | "bad" | "warn"; text: string } {
  const fail = rows.filter((r) => r.state === "fail").length;
  const warn = rows.filter((r) => r.state === "warn").length;
  const pass = rows.filter((r) => r.state === "pass").length;
  if (fail) return { tone: "bad", text: `${fail} of ${rows.length} checks failed` };
  if (warn) return { tone: "warn", text: `${pass} passed, ${warn} could not be confirmed` };
  return { tone: "ok", text: `All ${pass} checks passed` };
}
