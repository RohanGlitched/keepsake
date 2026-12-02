// Devnet round trip for the Keepsake escrow program.
// Keys are read from ~/.config/long-tail/keepsake/ (never from the repo).
// Usage: node roundtrip.mjs  (writes ../devnet-roundtrip.json)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  ComputeBudgetProgram,
} from "@solana/web3.js";
import { createMintToCheckedInstruction } from "@solana/spl-token";
import * as k from "./keepsake.mjs";

const RPC = process.env.SOLANA_RPC_DEVNET || "https://api.devnet.solana.com";
const KEYS = path.join(os.homedir(), ".config/long-tail/keepsake");
const here = path.dirname(new URL(import.meta.url).pathname);
const devnet = JSON.parse(fs.readFileSync(path.join(here, "..", "devnet.json"), "utf8"));
const programId = new PublicKey(devnet.programId);

const load = (n) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(KEYS, `${n}.json`), "utf8"))));
const relayer = load("relayer");
const issuer = load("issuer");
const sender = load("sender");
const recipient = load("recipient");
const guest1 = load("guest1");
const guest2 = load("guest2");

const conn = new Connection(RPC, { commitment: "confirmed", disableRetryOnRateLimit: false });
const OUT = path.join(here, "..", "devnet-roundtrip.json");
// STAGES=A,B,C,D,E (default all). D2 = keeper: release accepted gifts whose date has passed.
const STAGES = new Set((process.env.STAGES || "A,B,C,D,E").split(","));
const prior = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : null;
const log = prior?.steps ?? [];
const results = { cluster: "devnet", programId: devnet.programId, startedAt: prior?.startedAt ?? new Date().toISOString(), steps: log };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Public devnet RPC rate-limits websockets; confirm by polling instead.
async function sendAndConfirmTransaction(c, tx, signers) {
  tx.recentBlockhash = (await c.getLatestBlockhash("confirmed")).blockhash;
  tx.sign(...signers);
  const sig = await c.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 5 });
  for (let i = 0; i < 60; i++) {
    await sleep(1500);
    const st = (await c.getSignatureStatuses([sig])).value[0];
    if (st?.err) throw new Error(`tx ${sig} failed: ${JSON.stringify(st.err)}`);
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return sig;
  }
  throw new Error(`tx ${sig} not confirmed in time`);
}

const mints = {
  sp: { mint: new PublicKey(devnet.mints.practiceSp.address), tp: k.TOKEN_2022_PROGRAM, dec: 8 },
  gold: { mint: new PublicKey(devnet.mints.practiceGold.address), tp: k.TOKEN_2022_PROGRAM, dec: 6 },
  usd: { mint: new PublicKey(devnet.mints.practiceUsd.address), tp: k.TOKEN_PROGRAM, dec: 6 },
};

const cu = () => ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 });

async function send(label, ixs, signers) {
  const tx = new Transaction().add(cu(), ...ixs);
  tx.feePayer = relayer.publicKey;
  const all = [relayer, ...signers.filter((s) => !s.publicKey.equals(relayer.publicKey))];
  const sig = await sendAndConfirmTransaction(conn, tx, all);
  log.push({ label, signature: sig, explorer: `https://explorer.solana.com/tx/${sig}?cluster=devnet` });
  console.log(`${label}: ${sig}`);
  return sig;
}

async function expectFail(label, ixs, signers, code) {
  const tx = new Transaction().add(cu(), ...ixs);
  tx.feePayer = relayer.publicKey;
  tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
  const all = [relayer, ...signers.filter((s) => !s.publicKey.equals(relayer.publicKey))];
  tx.sign(...all);
  const sim = await conn.simulateTransaction(tx);
  const err = JSON.stringify(sim.value.err);
  const ok = err.includes(`"Custom":${code}`);
  log.push({ label, simulated: true, expectedError: `${code} ${k.ERRORS[code]}`, got: err, pass: ok });
  console.log(`${label}: simulated -> ${err} ${ok ? "(expected)" : "(UNEXPECTED)"}`);
  if (!ok) throw new Error(`${label}: expected ${code}, got ${err}`);
}

async function balance(ta) {
  try {
    const b = await conn.getTokenAccountBalance(ta);
    return BigInt(b.value.amount);
  } catch {
    return null;
  }
}

async function fund(m, owner, amount) {
  const dest = k.ata(owner, m.mint, m.tp);
  await send(`fund ${owner.toBase58().slice(0, 4)} with ${amount} raw`, [
    k.createAtaIdempotent(relayer.publicKey, owner, m.mint, m.tp),
    createMintToCheckedInstruction(m.mint, dest, issuer.publicKey, amount, m.dec, [], m.tp),
  ], [issuer]);
  return dest;
}

const receipt = (s) => createHash("sha256").update(s).digest();

async function chainNow() {
  const slot = await conn.getSlot("confirmed");
  return (await conn.getBlockTime(slot)) ?? Math.floor(Date.now() / 1000);
}

// Keeper: every accepted gift whose unlock date has passed is released to its
// bound recipient (no claim signature needed). Also shows that cancel is refused.
async function keeper() {
  const accts = await conn.getProgramAccounts(programId, {
    filters: [{ dataSize: 232 }, { memcmp: { offset: 4, bytes: "2" } }], // status = 1 (accepted), base58 "2" = 0x01
  });
  const now = await chainNow();
  for (const { pubkey, account } of accts) {
    const g = k.decodeGift(account.data);
    if (g.unlockTs > now) continue;
    const m = Object.values(mints).find((x) => x.mint.equals(g.mint));
    if (!m) continue;
    if (g.sender.equals(sender.publicKey)) {
      await expectFail("D2 sender cancel after accept (expect AlreadyAccepted)", [
        k.cancel({ programId, sender: sender.publicKey, gift: pubkey, mint: m.mint, tokenProgram: m.tp, rentPayer: relayer.publicKey }),
      ], [sender], 6013);
    }
    await send(`D2 keeper releases accepted gift ${pubkey.toBase58().slice(0, 6)} after its date (no claim signature)`, [
      k.createAtaIdempotent(relayer.publicKey, g.recipient, m.mint, m.tp),
      k.open({ programId, claim: g.claimKey, claimSigns: false, mint: m.mint, tokenProgram: m.tp, recipient: g.recipient, rentPayer: g.rentPayer }),
    ], []);
    log.push({ label: "D2 result", gift: pubkey.toBase58(), giftClosed: (await conn.getAccountInfo(pubkey)) === null });
  }
}

// Crank: cancel any of the demo sender's open pots and refund every
// Contribution (found with getProgramAccounts on the gift field).
async function cleanupPots() {
  const pots = await conn.getProgramAccounts(programId, {
    filters: [{ dataSize: 232 }, { memcmp: { offset: 40, bytes: sender.publicKey.toBase58() } }],
  });
  for (const { pubkey, account } of pots) {
    const g = k.decodeGift(account.data);
    if (g.kind !== "pot" || !["open", "cancelled"].includes(g.status)) continue;
    const m = Object.values(mints).find((x) => x.mint.equals(g.mint));
    if (!m) continue;
    if (g.status === "open") {
      await send(`cleanup cancel pot ${pubkey.toBase58().slice(0, 6)}`, [
        k.createAtaIdempotent(relayer.publicKey, sender.publicKey, m.mint, m.tp),
        k.cancel({ programId, sender: sender.publicKey, gift: pubkey, mint: m.mint, tokenProgram: m.tp, rentPayer: g.rentPayer }),
      ], [sender]);
    }
    const chips = await conn.getProgramAccounts(programId, {
      filters: [{ dataSize: 128 }, { memcmp: { offset: 8, bytes: pubkey.toBase58() } }],
    });
    for (const c of chips) {
      const ch = k.decodeContribution(c.account.data);
      await send(`cleanup refund ${ch.contributor.toBase58().slice(0, 4)} from pot ${pubkey.toBase58().slice(0, 6)}`, [
        k.refund({ programId, gift: pubkey, contributor: ch.contributor, mint: m.mint, tokenProgram: m.tp, rentPayer: g.rentPayer }),
      ], []);
    }
    log.push({ label: "cleanup result", gift: pubkey.toBase58(), giftClosed: (await conn.getAccountInfo(pubkey)) === null });
  }
}

async function main() {
  const startLamports = await conn.getBalance(relayer.publicKey);

  // A. Single gift: Practice S&P, create + deposit in one tx, open by claim key.
  if (STAGES.has("A")) {
    const m = mints.sp;
    const src = await fund(m, sender.publicKey, 10_000_000n);
    const claim = Keypair.generate();
    const [gift] = k.giftPda(programId, claim.publicKey);
    await send("A create+deposit single gift (pSPY 0.025)", [
      k.createAtaIdempotent(relayer.publicKey, gift, m.mint, m.tp),
      k.create({ programId, payer: relayer.publicKey, sender: sender.publicKey, mint: m.mint, tokenProgram: m.tp, claim: claim.publicKey, kind: k.KIND_SINGLE, receiptHash: receipt("A") }),
      k.deposit({ programId, contributor: sender.publicKey, gift, mint: m.mint, tokenProgram: m.tp, source: src, isPot: false, payer: sender.publicKey, mode: { exact: 2_500_000n } }),
    ], [sender]);
    const g = k.decodeGift((await conn.getAccountInfo(gift)).data);
    log.push({ label: "A gift state", gift: gift.toBase58(), status: g.status, totalIn: g.totalIn.toString(), vault: k.ata(gift, m.mint, m.tp).toBase58() });
    await send("A open by claim key -> recipient", [
      k.createAtaIdempotent(relayer.publicKey, recipient.publicKey, m.mint, m.tp),
      k.open({ programId, claim: claim.publicKey, claimSigns: true, mint: m.mint, tokenProgram: m.tp, recipient: recipient.publicKey, rentPayer: relayer.publicKey }),
    ], [claim]);
    const got = await balance(k.ata(recipient.publicKey, m.mint, m.tp));
    const closed = (await conn.getAccountInfo(gift)) === null;
    log.push({ label: "A result", recipientBalanceRaw: got?.toString(), giftClosed: closed });
    if (!closed) throw new Error("A: gift not closed");
  }

  // B. Pot: Practice Gold, two guests (one chips twice), close, couple opens, Contributions closed.
  if (STAGES.has("B")) {
    const m = mints.gold;
    const s1 = await fund(m, guest1.publicKey, 50_000n);
    const s2 = await fund(m, guest2.publicKey, 30_000n);
    const claim = Keypair.generate();
    const [gift] = k.giftPda(programId, claim.publicKey);
    await send("B create pot (pXAU)", [
      k.createAtaIdempotent(relayer.publicKey, gift, m.mint, m.tp),
      k.create({ programId, payer: relayer.publicKey, sender: sender.publicKey, mint: m.mint, tokenProgram: m.tp, claim: claim.publicKey, kind: k.KIND_POT, receiptHash: receipt("B") }),
    ], [sender]);
    await send("B guest1 chips in 0.02 pXAU", [
      k.deposit({ programId, contributor: guest1.publicKey, gift, mint: m.mint, tokenProgram: m.tp, source: s1, isPot: true, payer: relayer.publicKey, mode: { exact: 20_000n } }),
    ], [guest1]);
    await send("B guest2 chips in 0.03 pXAU", [
      k.deposit({ programId, contributor: guest2.publicKey, gift, mint: m.mint, tokenProgram: m.tp, source: s2, isPot: true, payer: relayer.publicKey, mode: { exact: 30_000n } }),
    ], [guest2]);
    await send("B guest1 chips in again 0.005 pXAU", [
      k.deposit({ programId, contributor: guest1.publicKey, gift, mint: m.mint, tokenProgram: m.tp, source: s1, isPot: true, payer: relayer.publicKey, mode: { exact: 5_000n } }),
    ], [guest1]);
    const g = k.decodeGift((await conn.getAccountInfo(gift)).data);
    const c1 = k.decodeContribution((await conn.getAccountInfo(k.chipPda(programId, gift, guest1.publicKey)[0])).data);
    log.push({ label: "B pot state", gift: gift.toBase58(), totalIn: g.totalIn.toString(), contributors: g.contributors, guest1AmountIn: c1.amountIn.toString(), guest1Chips: c1.chips });
    await send("B organiser closes the pot", [k.closePot({ programId, sender: sender.publicKey, gift })], [sender]);
    await expectFail("B chip-in after close_pot (expect PotClosed)", [
      k.deposit({ programId, contributor: guest2.publicKey, gift, mint: m.mint, tokenProgram: m.tp, source: s2, isPot: true, payer: relayer.publicKey, mode: { exact: 1n } }),
    ], [guest2], 6015);
    await send("B couple opens the pot", [
      k.createAtaIdempotent(relayer.publicKey, recipient.publicKey, m.mint, m.tp),
      k.open({ programId, claim: claim.publicKey, claimSigns: true, mint: m.mint, tokenProgram: m.tp, recipient: recipient.publicKey, rentPayer: relayer.publicKey }),
    ], [claim]);
    await send("B close leftover Contributions", [
      k.closeChip({ programId, gift, contributor: guest1.publicKey, rentPayer: relayer.publicKey }),
      k.closeChip({ programId, gift, contributor: guest2.publicKey, rentPayer: relayer.publicKey }),
    ], []);
    log.push({ label: "B result", recipientGoldRaw: (await balance(k.ata(recipient.publicKey, m.mint, m.tp)))?.toString() });
  }

  // C. Single gift on plain SPL Token (Practice Dollars), then the sender cancels.
  if (STAGES.has("C")) {
    const m = mints.usd;
    const src = await fund(m, sender.publicKey, 10_000_000n);
    const claim = Keypair.generate();
    const [gift] = k.giftPda(programId, claim.publicKey);
    await send("C create+deposit single gift (pUSD 5)", [
      k.createAtaIdempotent(relayer.publicKey, gift, m.mint, m.tp),
      k.create({ programId, payer: relayer.publicKey, sender: sender.publicKey, mint: m.mint, tokenProgram: m.tp, claim: claim.publicKey, kind: k.KIND_SINGLE, receiptHash: receipt("C") }),
      k.deposit({ programId, contributor: sender.publicKey, gift, mint: m.mint, tokenProgram: m.tp, source: src, isPot: false, payer: sender.publicKey, mode: { delta: 5_000_000n } }),
    ], [sender]);
    await send("C sender cancels before it is opened", [
      k.cancel({ programId, sender: sender.publicKey, gift, mint: m.mint, tokenProgram: m.tp, rentPayer: relayer.publicKey }),
    ], [sender]);
    log.push({ label: "C result", senderBalanceRaw: (await balance(src))?.toString(), giftClosed: (await conn.getAccountInfo(gift)) === null });
  }

  // D. Time capsule: sealed ~70 s, accepted now, released by a keeper (no claim signature) after the date.
  if (STAGES.has("D")) {
    const m = mints.sp;
    const src = k.ata(sender.publicKey, m.mint, m.tp);
    const claim = Keypair.generate();
    const [gift] = k.giftPda(programId, claim.publicKey);
    const unlockTs = (await chainNow()) + 70;
    await send(`D create+deposit sealed gift (unlock ${new Date(unlockTs * 1000).toISOString()})`, [
      k.createAtaIdempotent(relayer.publicKey, gift, m.mint, m.tp),
      k.create({ programId, payer: relayer.publicKey, sender: sender.publicKey, mint: m.mint, tokenProgram: m.tp, claim: claim.publicKey, kind: k.KIND_SINGLE, unlockTs, receiptHash: receipt("D") }),
      k.deposit({ programId, contributor: sender.publicKey, gift, mint: m.mint, tokenProgram: m.tp, source: src, isPot: false, payer: sender.publicKey, mode: { exact: 1_000_000n } }),
    ], [sender]);
    await send("D recipient accepts now", [k.accept({ programId, claim: claim.publicKey, recipient: recipient.publicKey })], [claim]);
    await expectFail("D open before the date (expect Sealed)", [
      k.open({ programId, claim: claim.publicKey, claimSigns: false, mint: m.mint, tokenProgram: m.tp, recipient: recipient.publicKey, rentPayer: relayer.publicKey }),
    ], [], 6014);
    await expectFail("D sender cancel after accept (expect AlreadyAccepted)", [
      k.cancel({ programId, sender: sender.publicKey, gift, mint: m.mint, tokenProgram: m.tp, rentPayer: relayer.publicKey }),
    ], [sender], 6013);
    while ((await chainNow()) < unlockTs + 2) await new Promise((r) => setTimeout(r, 5000));
    await send("D keeper releases it after the date (no claim signature)", [
      k.open({ programId, claim: claim.publicKey, claimSigns: false, mint: m.mint, tokenProgram: m.tp, recipient: recipient.publicKey, rentPayer: relayer.publicKey }),
    ], []);
    log.push({ label: "D result", giftClosed: (await conn.getAccountInfo(gift)) === null });
  }

  // D2. Keeper: find accepted gifts whose date has passed and release them.
  if (STAGES.has("D2")) await keeper();

  // E. Pot cancelled: pro-rata refunds via the crank; the last refund closes everything.
  if (STAGES.has("E")) {
    const m = mints.gold;
    const s1 = k.ata(guest1.publicKey, m.mint, m.tp);
    const s2 = k.ata(guest2.publicKey, m.mint, m.tp);
    const claim = Keypair.generate();
    const [gift] = k.giftPda(programId, claim.publicKey);
    await send("E create pot (pXAU)", [
      k.createAtaIdempotent(relayer.publicKey, gift, m.mint, m.tp),
      k.create({ programId, payer: relayer.publicKey, sender: sender.publicKey, mint: m.mint, tokenProgram: m.tp, claim: claim.publicKey, kind: k.KIND_POT, receiptHash: receipt("E") }),
    ], [sender]);
    if (((await balance(s2)) ?? 0n) < 400n) await fund(m, guest2.publicKey, 1_000n);
    const b1 = await balance(s1);
    const b2 = await balance(s2);
    await send("E guest1 chips in 0.01 pXAU", [
      k.deposit({ programId, contributor: guest1.publicKey, gift, mint: m.mint, tokenProgram: m.tp, source: s1, isPot: true, payer: relayer.publicKey, mode: { exact: 10_000n } }),
    ], [guest1]);
    await send("E guest2 chips in 0.0004 pXAU", [
      k.deposit({ programId, contributor: guest2.publicKey, gift, mint: m.mint, tokenProgram: m.tp, source: s2, isPot: true, payer: relayer.publicKey, mode: { exact: 400n } }),
    ], [guest2]);
    await send("E organiser cancels the pot", [
      k.createAtaIdempotent(relayer.publicKey, sender.publicKey, m.mint, m.tp),
      k.cancel({ programId, sender: sender.publicKey, gift, mint: m.mint, tokenProgram: m.tp, rentPayer: relayer.publicKey }),
    ], [sender]);
    await send("E refund guest1 + guest2 (crank)", [
      k.refund({ programId, gift, contributor: guest1.publicKey, mint: m.mint, tokenProgram: m.tp, rentPayer: relayer.publicKey }),
      k.refund({ programId, gift, contributor: guest2.publicKey, mint: m.mint, tokenProgram: m.tp, rentPayer: relayer.publicKey }),
    ], []);
    log.push({
      label: "E result",
      guest1Restored: (await balance(s1)) === b1,
      guest2Restored: (await balance(s2)) === b2,
      giftClosed: (await conn.getAccountInfo(gift)) === null,
    });
  }

  if (STAGES.has("CLEANUP")) await cleanupPots();

  const endLamports = await conn.getBalance(relayer.publicKey);
  results.relayerSpentLamports = startLamports - endLamports;
  results.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(here, "..", "devnet-roundtrip.json"), JSON.stringify(results, null, 2));
  console.log(`relayer spent ${startLamports - endLamports} lamports`);
}

main().catch((e) => {
  console.error(e);
  results.error = String(e?.message ?? e);
  fs.writeFileSync(path.join(here, "..", "devnet-roundtrip.json"), JSON.stringify(results, null, 2));
  process.exit(1);
});
