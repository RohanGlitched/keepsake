import { rateOk, rateCount } from "../limits";
import "server-only";
import crypto from "node:crypto";
import bs58 from "bs58";
import { Keypair, Message, PublicKey, Transaction, type Connection, type TransactionInstruction } from "@solana/web3.js";
import { checkClaimMessageStrict } from "./verify";
import { mintAllowed } from "./allow";
import { withHookAccounts } from "./hooks";
import { createMintToCheckedInstruction } from "@solana/spl-token";
import { giftConn, readMints, CLUSTER } from "../rpc";
import {
  ata, chipPda, createAtaIdempotent, decodeContribution, decodeGift, giftPda, ixAccept, ixCancel, ixClosePot, ixCreate, ixDeposit, ixOpen,
  programId, setComputeLimit, tokenProgramOf, CHIP_SIZE, GIFT_SIZE, explainError, type GiftAccount,
} from "./program";
import { PRACTICE } from "../catalogue";
import { store } from "../store";
import { uiToRaw } from "../amount";

// The relayer pays fees and rent so senders' and recipients' wallets never need SOL.
// It only signs transactions this server built, from an allowlisted program set.

let relayerKp: Keypair | null = null;
let faucetKp: Keypair | null = null;
export const relayer = () => (relayerKp ??= Keypair.fromSecretKey(bs58.decode(process.env.RELAYER_SECRET_KEY || "")));
export const faucet = () => (faucetKp ??= Keypair.fromSecretKey(bs58.decode(process.env.PRACTICE_FAUCET_SECRET_KEY || "")));
export const relayerConfigured = () => Boolean(process.env.RELAYER_SECRET_KEY);

// `create` is the reserve floor for anything that fronts rent: new gifts stop well before the wallet is empty, and the
// keeper's opens and refunds (which give rent back) keep working below it.
export const FLOORS = { open: 0.01, create: 0.1, exit: 0.05 } as const;
/** Most sponsored creations (gifts and first chip-ins, all callers together) per day. Rotating IPs does not get around this. */
export const DAILY_RENT_BUDGET = 1000;
/** Most unopened (still on-chain) gifts one sender wallet may have sponsored at a time. */
export const MAX_UNOPENED_PER_SENDER = 8;
/** Longest seal the sponsored send flow accepts (the rent stays locked until the gift opens). */
export const MAX_SEAL_DAYS = 366;
/** Most unsigned builds one IP may ask for per day (builds that never land cost nothing, but they are still work). */
export const MAX_BUILDS_PER_IP_DAY = 60;
/** Most times the fee wallet opens a token account for one owner per day (the owner could close it and keep the rent). */
export const MAX_SPONSORED_ACCOUNTS_PER_OWNER_DAY = 3;
const LAMPORTS = 1e9;

let balCache: { at: number; sol: number } | null = null;
export async function relayerBalance(): Promise<number | null> {
  if (balCache && Date.now() - balCache.at < 15_000) return balCache.sol;
  try {
    const l = await giftConn().getBalance(relayer().publicKey, "confirmed");
    balCache = { at: Date.now(), sol: l / LAMPORTS };
    return balCache.sol;
  } catch {
    return balCache?.sol ?? null;
  }
}
export async function floorOk(cls: keyof typeof FLOORS) {
  const b = await relayerBalance();
  return b == null ? true : b >= FLOORS[cls];
}

/** True while today's shared budget of sponsored creations has room. Checking does not spend it: a build that is never signed costs nothing. */
export async function rentBudgetLeft(): Promise<boolean> {
  const used = await rateCount("rent:all", 24 * 3600_000).catch(() => null);
  return used == null || used < DAILY_RENT_BUDGET;
}
/** Spends one unit when a sponsored creation has actually landed on chain. */
export async function spendRent(): Promise<void> {
  await rateOk("rent:all", Number.MAX_SAFE_INTEGER, 24 * 3600_000).catch(() => {});
}
export const rentUsedToday = () => rateCount("rent:all", 24 * 3600_000);
/** Per-IP cap on builds per day, so unsigned calls cannot run up work for everyone. */
export const buildsPerIpOk = (ip: string) => rateOk(`builds:${ip}`, MAX_BUILDS_PER_IP_DAY, 24 * 3600_000);
/** The fee wallet opens a token account for an owner at most a few times a day: an owner who closes it keeps the rent, so it is capped. */
export const sponsoredAccountOk = (owner: string) => rateOk(`ata:${owner}`, MAX_SPONSORED_ACCOUNTS_PER_OWNER_DAY, 24 * 3600_000);
/** The house wallets (relayer and practice faucet) never appear as a caller's own account in a built transaction. */
export const isHouse = (pk: string) => {
  try { return pk === relayer().publicKey.toBase58() || pk === faucet().publicKey.toBase58(); } catch { return false; }
};

let rentCache: { at: number; sol: number } | null = null;
/** Rent one gift locks (the Gift account plus its vault token account), from the node's rent-exempt minimums. */
export async function rentPerGiftSol(): Promise<number> {
  if (rentCache && Date.now() - rentCache.at < 3600_000) return rentCache.sol;
  try {
    const c = giftConn();
    const [g, v] = await Promise.all([c.getMinimumBalanceForRentExemption(GIFT_SIZE), c.getMinimumBalanceForRentExemption(165)]);
    rentCache = { at: Date.now(), sol: (g + v) / LAMPORTS };
    return rentCache.sol;
  } catch {
    return rentCache?.sol ?? 0.0017;
  }
}

/** How many of this sender's gifts are still on chain (unopened, uncancelled). null if the chain can't be read. */
export async function unopenedBySender(sender: string): Promise<number | null> {
  try {
    const mine = await store.listGifts({ sender, limit: 200 });
    let n = 0;
    for (let i = 0; i < mine.length; i += 100) {
      const infos = await giftConn().getMultipleAccountsInfo(mine.slice(i, i + 100).map((g) => new PublicKey(g.address)), "confirmed");
      n += infos.filter((a) => a && a.owner.equals(programId())).length;
    }
    return n;
  } catch {
    return null;
  }
}

// Pace: per key (IP or wallet) and overall, counted in shared Firestore buckets (lib/limits.ts).
export function paced(key: string, max: number, windowMs: number): Promise<boolean> {
  return rateOk(key, max, windowMs);
}

async function finalize(ixs: TransactionInstruction[], signers: Keypair[], conn: Connection = giftConn()) {
  const tx = new Transaction();
  tx.feePayer = relayer().publicKey;
  const { blockhash, lastValidBlockHeight } = await retry(() => conn.getLatestBlockhash("confirmed"));
  tx.recentBlockhash = blockhash;
  tx.lastValidBlockHeight = lastValidBlockHeight;
  tx.add(...ixs);
  tx.partialSign(relayer(), ...signers);
  return tx;
}

export async function readGift(address: string): Promise<{ account: GiftAccount | null; lamports: number } | null> {
  try {
    const acc = await giftConn().getAccountInfo(new PublicKey(address), "confirmed");
    if (!acc) return { account: null, lamports: 0 };
    if (!acc.owner.equals(programId())) return null;
    return { account: decodeGift(acc.data), lamports: acc.lamports };
  } catch {
    return null;
  }
}

export async function vaultBalance(gift: string, mint: string, program: "token" | "token-2022"): Promise<string | null> {
  try {
    const v = ata(new PublicKey(gift), new PublicKey(mint), tokenProgramOf(program));
    const b = await giftConn().getTokenAccountBalance(v, "confirmed");
    return b.value.amount;
  } catch {
    return null;
  }
}

export async function listChips(gift: string) {
  try {
    const accs = await giftConn().getProgramAccounts(programId(), {
      commitment: "confirmed",
      filters: [{ dataSize: CHIP_SIZE }, { memcmp: { offset: 8, bytes: gift } }],
    });
    return accs.map((a) => ({ address: a.pubkey.toBase58(), ...decodeContribution(a.account.data) }));
  } catch {
    return null;
  }
}

/** Practice amount: dollars → practice tokens at the real price of the token it mirrors. */
export async function practiceRaw(basket: string, usd: number, priceUsd: number) {
  const p = PRACTICE[basket];
  const st = (await readMints([p.mint], giftConn(), 3600))[p.mint];
  const mult = st?.multiplier ?? p.multiplier;
  return { raw: uiToRaw(usd / priceUsd, p.decimals, mult), multiplier: mult, practice: p };
}

/** Create (+ practice mint standing in for the Jupiter swap) + deposit, in one tx the sender signs once. */
export async function buildCreate(a: {
  basket: string; sender: string; claim: string; amountRaw: bigint; kind: number; flags: number; unlockTs: number; receiptHash: Uint8Array;
}) {
  const p = PRACTICE[a.basket];
  const mint = new PublicKey(p.mint);
  const tp = tokenProgramOf(p.program);
  const sender = new PublicKey(a.sender);
  const claim = new PublicKey(a.claim);
  const [gift] = giftPda(claim);
  const payer = relayer().publicKey;
  const ixs: TransactionInstruction[] = [setComputeLimit(260_000), createAtaIdempotent(payer, gift, mint, tp)];
  ixs.push(ixCreate({ payer, sender, mint, tokenProgram: tp, claim, kind: a.kind, flags: a.flags, unlockTs: a.unlockTs, receiptHash: a.receiptHash }));
  const signers: Keypair[] = [];
  if (a.amountRaw > 0n) {
    const src = ata(sender, mint, tp);
    ixs.push(createAtaIdempotent(payer, sender, mint, tp));
    ixs.push(createMintToCheckedInstruction(mint, src, faucet().publicKey, a.amountRaw, p.decimals, [], tp));
    ixs.push(ixDeposit({ contributor: sender, gift, mint, tokenProgram: tp, source: src, isPot: a.kind === 1, payer, exact: a.amountRaw }));
    signers.push(faucet());
  }
  const tx = await finalize(ixs, signers);
  return { gift: gift.toBase58(), tx: tx.serialize({ requireAllSignatures: false }).toString("base64") };
}

/** A guest's chip-in to a pot (practice mint stands in for the swap). The relayer co-signs as rent payer. */
/** At most this many chip-ins per pot (each one costs the fee wallet rent for a chip account). */
export const MAX_CHIPS_PER_POT = 200;

export async function buildChip(a: { gift: string; contributor: string; basket: string; amountRaw: bigint }) {
  if (relayer().publicKey.toBase58() === a.contributor || faucet().publicKey.toBase58() === a.contributor) throw new Error("A chip-in is never built for Keepsake's own wallets.");
  const cur = await readGift(a.gift);
  if (cur?.account && cur.account.contributors >= MAX_CHIPS_PER_POT) throw new Error(`This pot already has ${MAX_CHIPS_PER_POT} chip-ins, which is the most one pot takes.`);
  // A random compute-unit limit makes every chip-in transaction unique, even within one blockhash. The signed thanks link
  // is bound to it, so a link issued for someone else's build can never be used with this transaction.
  const units = 200_000 + crypto.randomInt(1_200_000);
  const p = PRACTICE[a.basket];
  const mint = new PublicKey(p.mint);
  const tp = tokenProgramOf(p.program);
  const who = new PublicKey(a.contributor);
  const gift = new PublicKey(a.gift);
  const payer = relayer().publicKey;
  const src = ata(who, mint, tp);
  const tx = await finalize(
    [
      setComputeLimit(units),
      createAtaIdempotent(payer, who, mint, tp),
      createMintToCheckedInstruction(mint, src, faucet().publicKey, a.amountRaw, p.decimals, [], tp),
      ixDeposit({ contributor: who, gift, mint, tokenProgram: tp, source: src, isPot: true, payer, exact: a.amountRaw }),
    ],
    [faucet()],
  );
  return { units, chip: chipPda(gift, who)[0].toBase58(), tx: tx.serialize({ requireAllSignatures: false }).toString("base64") };
}

export async function buildCancel(a: { gift: GiftAccount; giftAddress: string }) {
  const g = a.gift;
  const mint = new PublicKey(g.mint);
  const tp = tokenProgramOf(g.tokenProgram);
  const sender = new PublicKey(g.sender);
  const tx = await finalize(
    [
      createAtaIdempotent(relayer().publicKey, sender, mint, tp),
      await withHookAccounts(ixCancel({ sender, gift: new PublicKey(a.giftAddress), mint, tokenProgram: tp, rentPayer: new PublicKey(g.rentPayer) }), { mint: g.mint, vault: ata(new PublicKey(a.giftAddress), mint, tp), destination: ata(sender, mint, tp), authority: new PublicKey(a.giftAddress), amount: BigInt(g.totalIn) }),
    ],
    [],
  );
  return tx.serialize({ requireAllSignatures: false }).toString("base64");
}

export async function buildClosePot(a: { gift: GiftAccount; giftAddress: string }) {
  const tx = await finalize([ixClosePot({ sender: new PublicKey(a.gift.sender), gift: new PublicKey(a.giftAddress) })], []);
  return tx.serialize({ requireAllSignatures: false }).toString("base64");
}

// ---------- claim: prepare → browser signs with the claim key → submit ----------

export async function prepareClaim(a: { giftAddress: string; gift: GiftAccount; recipient: string; action: "open" | "accept" }) {
  // Opening makes the recipient's token account at the fee wallet's cost; the owner could close it and keep the rent, so it is capped per wallet per day.
  if (a.action === "open" && !(await sponsoredAccountOk(a.recipient))) throw new Error("Too many accounts were opened for this wallet today.");
  const g = a.gift;
  const claim = new PublicKey(g.claimKey);
  const recipient = new PublicKey(a.recipient);
  const mint = new PublicKey(g.mint);
  const tp = tokenProgramOf(g.tokenProgram);
  const ixs =
    a.action === "accept"
      ? [ixAccept({ claim, recipient })]
      : [setComputeLimit(200_000), createAtaIdempotent(relayer().publicKey, recipient, mint, tp), await withHookAccounts(ixOpen({ claim, claimSigns: true, mint, tokenProgram: tp, recipient, rentPayer: new PublicKey(g.rentPayer) }), { mint: g.mint, vault: ata(giftPda(claim)[0], mint, tp), destination: ata(recipient, mint, tp), authority: giftPda(claim)[0], amount: BigInt(g.totalIn) })];
  const tx = await finalize(ixs, []);
  const msg = tx.serializeMessage();
  const hash = crypto.createHash("sha256").update(msg).digest("hex");
  // Nothing is remembered: submitClaim re-checks whatever the link's key signed (see checkClaimMessageStrict).
  void hash;
  return { message: msg.toString("base64"), relayer: relayer().publicKey.toBase58() };
}

export async function submitClaim(a: { giftAddress: string; message: string; signature: string; recipient: string; action: "open" | "accept" }) {
  const g = await readGift(a.giftAddress);
  if (!g) throw new Error("We couldn't reach the network. Try again in a moment.");
  if (!g.account) throw new Error("This gift has already been opened or cancelled.");
  if (!mintAllowed(g.account.mint)) throw new Error("This token isn't one Keepsake sponsors.");
  const check = checkClaimMessageStrict({
    messageB64: a.message, claim: new PublicKey(g.account.claimKey), recipient: new PublicKey(a.recipient), mint: new PublicKey(g.account.mint),
    program: g.account.tokenProgram, relayer: relayer().publicKey, action: a.action,
  });
  if (!check.ok) throw new Error(`Refused: ${check.reason}`);
  const msg = Buffer.from(a.message, "base64");
  const tx = Transaction.populate(Message.from(msg));
  tx.addSignature(new PublicKey(g.account.claimKey), Buffer.from(bs58.decode(a.signature)));
  tx.partialSign(relayer());
  if (!tx.verifySignatures()) throw new Error("The link's signature didn't check out. Open the link again.");
  return sendAndConfirm(tx.serialize());
}

/** An accepted gift past its date can be opened by anyone; the keeper and the recipient's visit both do this. */
export async function openAccepted(a: { giftAddress: string; gift: GiftAccount }) {
  const g = a.gift;
  if (!g.recipient) throw new Error("Not accepted yet");
  // The fee wallet pays for the recipient's token account, so only sponsored mints get opened for free.
  if (!mintAllowed(g.mint)) throw new Error("This token isn't one Keepsake sponsors.");
  const mint = new PublicKey(g.mint);
  const tp = tokenProgramOf(g.tokenProgram);
  const recipient = new PublicKey(g.recipient);
  const tx = await finalize(
    [
      setComputeLimit(200_000),
      createAtaIdempotent(relayer().publicKey, recipient, mint, tp),
      await withHookAccounts(ixOpen({ claim: new PublicKey(g.claimKey), claimSigns: false, mint, tokenProgram: tp, recipient, rentPayer: new PublicKey(g.rentPayer) }), { mint: g.mint, vault: ata(giftPda(new PublicKey(g.claimKey))[0], mint, tp), destination: ata(recipient, mint, tp), authority: giftPda(new PublicKey(g.claimKey))[0], amount: BigInt(g.totalIn) }),
    ],
    [],
  );
  return sendAndConfirm(tx.serialize());
}

/** Sends a fully signed transaction, simulating first so failures come back as one sentence. */
/** The public devnet node answers 429 when busy: retry those calls with a short backoff instead of failing a transaction that may be fine. */
async function retry<T>(f: () => Promise<T>, tries = 5): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await f(); } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (i >= tries - 1 || !/429|Too Many Requests|rate limit|fetch failed|ETIMEDOUT|ECONNRESET/i.test(m)) throw e;
      await new Promise((r) => setTimeout(r, 600 * (i + 1) + Math.random() * 400));
    }
  }
}

export async function sendAndConfirm(raw: Uint8Array | Buffer): Promise<string> {
  const conn = giftConn();
  const tx = Transaction.from(raw);
  const sim = await retry(() => conn.simulateTransaction(tx));
  if (sim.value.err) throw new Error(explainError(JSON.stringify(sim.value.err) + " " + (sim.value.logs ?? []).join("\n")));
  const sig = await retry(() => conn.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 3 }));
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    // A busy node must not turn a landed transaction into a reported failure: keep polling until the deadline.
    const st = await conn.getSignatureStatuses([sig]).catch(() => null);
    const s = st?.value[0];
    if (s?.err) throw new Error(explainError(JSON.stringify(s.err)));
    if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return sig;
    await new Promise((r) => setTimeout(r, 1200));
  }
  // The transaction was sent and may still land: hand the signature back so a caller (the keeper) can still name it.
  throw Object.assign(new Error("The network is slow to confirm. Check the proof link in a minute."), { signature: sig });
}

/** Checks a client-signed tx only touches allowlisted programs and is paid by our relayer, then sends it. */
export async function relayClientSigned(b64: string) {
  const raw = Buffer.from(b64, "base64");
  const tx = Transaction.from(raw);
  if (!tx.feePayer?.equals(relayer().publicKey)) throw new Error("Unexpected fee payer");
  const allowed = new Set([programId().toBase58(), "ComputeBudget111111111111111111111111111111", "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"]);
  for (const ix of tx.instructions) if (!allowed.has(ix.programId.toBase58())) throw new Error("Unexpected program in transaction");
  if (!tx.verifySignatures()) throw new Error("A signature is missing or doesn't check out");
  return sendAndConfirm(raw);
}

/** A sender's top-up of their own single gift (practice mint stands in for the swap). The relayer pays fees; only the gift's sender can deposit (the program checks). */
export async function buildTopUp(a: { gift: string; sender: string; basket: string; amountRaw: bigint }) {
  if (isHouse(a.sender)) throw new Error("A top-up is never built for Keepsake's own wallets.");
  const p = PRACTICE[a.basket];
  const mint = new PublicKey(p.mint);
  const tp = tokenProgramOf(p.program);
  const who = new PublicKey(a.sender);
  const gift = new PublicKey(a.gift);
  const payer = relayer().publicKey;
  const src = ata(who, mint, tp);
  const tx = await finalize(
    [
      setComputeLimit(200_000),
      createAtaIdempotent(payer, who, mint, tp),
      createMintToCheckedInstruction(mint, src, faucet().publicKey, a.amountRaw, p.decimals, [], tp),
      ixDeposit({ contributor: who, gift, mint, tokenProgram: tp, source: src, isPot: false, payer, exact: a.amountRaw }),
    ],
    [faucet()],
  );
  return tx.serialize({ requireAllSignatures: false }).toString("base64");
}

export const explorer = (kind: "tx" | "address", id: string) =>
  `https://explorer.solana.com/${kind}/${id}${CLUSTER === "devnet" ? "?cluster=devnet" : ""}`;

/** Relayer-signed, relayer-paid transaction of crank instructions (keeper work). */
export async function sendCrank(ixs: TransactionInstruction[]): Promise<string> {
  const tx = await finalize([setComputeLimit(300_000), ...ixs], []);
  return sendAndConfirm(tx.serialize());
}
