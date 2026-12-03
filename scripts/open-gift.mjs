#!/usr/bin/env node
// Open a Keepsake gift straight from the on-chain program. No Keepsake website, API or relayer is involved:
// this script only talks to a Solana RPC node. It needs the link key (the part after # in the gift link,
// plus the passphrase if the card has one) and an ordinary wallet keypair file that pays the network fee
// and the small rent for the recipient's token account (about 0.003 SOL; on devnet get it free at https://faucet.solana.com).
// `--dry` only simulates and needs no SOL at all.
//
//   node scripts/open-gift.mjs --key <link key> [--pass "<passphrase>"] --keypair ~/.config/solana/id.json \
//        [--to <recipient wallet, default: the keypair's own address>] [--rpc <url>] [--program <id>] [--dry]
//
// Defaults to devnet and the devnet program. Needs: npm i @solana/web3.js bs58 @noble/hashes
import fs from "node:fs";
import web3 from "@solana/web3.js";
import bs58 from "bs58";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { scryptAsync } from "@noble/hashes/scrypt.js";
const { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, TransactionMessage, VersionedTransaction, SystemProgram, sendAndConfirmTransaction } = web3;

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const die = (m) => { console.error(`error: ${m}`); process.exit(1); };
const te = new TextEncoder();

const fragment = arg("key"), pass = arg("pass"), kpPath = arg("keypair");
if (!fragment || !kpPath) die("usage: node scripts/open-gift.mjs --key <link key> [--pass <passphrase>] --keypair <wallet.json> [--to <wallet>] [--rpc <url>] [--dry]");
const rpc = arg("rpc") || "https://api.devnet.solana.com";
const PROGRAM = new PublicKey(arg("program") || "75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV");
const TOKEN = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const TOKEN22 = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

let seed = bs58.decode(fragment.replace(/^#/, "").trim());
if (seed.length !== 32) die("that link key is not 32 bytes of base58");
if (pass) {
  const salt = new Uint8Array([...te.encode("keepsake/v1"), ...sha256(seed).slice(0, 16)]);
  const stretched = await scryptAsync(te.encode(pass.normalize("NFKC").trim().toLowerCase()), salt, { N: 2 ** 16, r: 8, p: 1, dkLen: 32 });
  seed = hkdf(sha256, new Uint8Array([...seed, ...stretched]), undefined, te.encode("keepsake/claim/v1"), 32);
}
const claim = Keypair.fromSeed(seed);
const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(kpPath, "utf8"))));
const recipient = new PublicKey(arg("to") || payer.publicKey.toBase58());
const conn = new Connection(rpc, "confirmed");

const [gift] = PublicKey.findProgramAddressSync([te.encode("gift"), claim.publicKey.toBuffer()], PROGRAM);
const acc = await conn.getAccountInfo(gift, "confirmed");
if (!acc) die(`no gift at ${gift.toBase58()}: it was already opened or cancelled, or the key${pass ? " or passphrase" : ""} is wrong`);
if (!acc.owner.equals(PROGRAM)) die("that account is not owned by the Keepsake program");
const d = acc.data;
const key = (o) => new PublicKey(d.subarray(o, o + 32));
const status = ["open", "accepted", "opened", "cancelled", "emptied"][d[4]];
const tokenProgram = d[6] === 0 ? TOKEN : TOKEN22;
const mint = key(72), rentPayer = key(136), fixedRecipient = key(104);
const unlockTs = Number(d.readBigInt64LE(168));
console.log(`gift ${gift.toBase58()} status ${status}, mint ${mint.toBase58()}, ${d.readBigUInt64LE(184)} raw units`);
if (status !== "open" && status !== "accepted") die(`this gift is ${status}, nothing to open`);
if (unlockTs * 1000 > Date.now()) die(`sealed until ${new Date(unlockTs * 1000).toISOString()}`);
if (status === "accepted" && !fixedRecipient.equals(recipient)) die(`this gift was accepted for ${fixedRecipient.toBase58()}; use --to with that address`);

const ata = (o) => PublicKey.findProgramAddressSync([o.toBuffer(), tokenProgram.toBuffer(), mint.toBuffer()], ATA_PROGRAM)[0];
const vault = ata(gift), dest = ata(recipient);
const m = (pubkey, isSigner, isWritable) => ({ pubkey, isSigner, isWritable });
const createDest = new TransactionInstruction({
  programId: ATA_PROGRAM, data: Buffer.from([1]),
  keys: [m(payer.publicKey, true, true), m(dest, false, true), m(recipient, false, false), m(mint, false, false), m(SystemProgram.programId, false, false), m(tokenProgram, false, false)],
});
const open = new TransactionInstruction({
  programId: PROGRAM, data: Buffer.from([3]),
  keys: [m(claim.publicKey, status === "open", false), m(gift, false, true), m(mint, false, true), m(vault, false, true), m(dest, false, true), m(recipient, false, false), m(rentPayer, false, true), m(tokenProgram, false, false)],
});
const tx = new Transaction().add(createDest, open);
tx.feePayer = payer.publicKey;
if (process.argv.includes("--dry")) {
  // Works with no SOL at all. The node still wants a fee payer that holds lamports, so the simulation borrows a funded public
  // account (the program's upgrade authority) as payer and pays nobody anything: no signatures are checked and nothing is sent.
  let simPayer = payer.publicKey;
  if ((await conn.getBalance(payer.publicKey)) < 5_000_000) {
    const pd = PublicKey.findProgramAddressSync([PROGRAM.toBuffer()], new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111"))[0];
    const info = await conn.getAccountInfo(pd);
    if (info && info.data[12] === 1) { const auth = new PublicKey(info.data.subarray(13, 45)); if ((await conn.getBalance(auth)) > 50_000_000) simPayer = auth; }
  }
  const dryCreate = new TransactionInstruction({ ...createDest, keys: createDest.keys.map((k, i) => (i === 0 ? { ...k, pubkey: simPayer } : k)) });
  const msg = new TransactionMessage({ payerKey: simPayer, recentBlockhash: "11111111111111111111111111111111", instructions: [dryCreate, open] }).compileToV0Message();
  const sim = await conn.simulateTransaction(new VersionedTransaction(msg), { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" });
  if (sim.value.err) { console.log(`simulation failed: ${JSON.stringify(sim.value.err)}`); (sim.value.logs || []).slice(-6).forEach((l) => console.log(`  ${l}`)); process.exit(1); }
  console.log(`simulation ok (${sim.value.unitsConsumed ?? "?"} compute units). A real open needs about 0.003 devnet SOL in the wallet: get some at https://faucet.solana.com`);
  process.exit(0);
}
const sig = await sendAndConfirmTransaction(conn, tx, status === "open" ? [payer, claim] : [payer], { commitment: "confirmed" });
console.log(`opened. signature ${sig}`);
console.log(`explorer: https://explorer.solana.com/tx/${sig}${rpc.includes("devnet") ? "?cluster=devnet" : ""}`);
