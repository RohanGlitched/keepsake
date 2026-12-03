// Creates the eight devnet practice mints, with PRACTICE_FAUCET_SECRET_KEY as the mint authority, and prints
// the PRACTICE_MINTS_JSON line to put in .env.local. Without it the server uses the mints we published, whose
// authority only we hold, so a fresh clone can read everything but cannot send gifts. With your own mints it can.
//
//   node scripts/create-practice-mints.mjs         (needs the faucet key from scripts/setup-keys.mjs, funded with about 0.05 devnet SOL)
//
// The mints mirror the real tokens' Token-2022 powers: stocks get a permanent delegate, pausable transfers and a UI
// multiplier; gold gets a permanent delegate; Bitcoin, dollars and euros are plain SPL Token. Devnet only.
import {
  ExtensionType, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, createInitializeMintInstruction, createInitializePermanentDelegateInstruction,
  createInitializePausableConfigInstruction, createInitializeScaledUiAmountConfigInstruction, getMintLen, MINT_SIZE,
} from "@solana/spl-token";
import { Keypair, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { devnet, fromB58, readEnv, writeEnv } from "./lib-env.mjs";

// basket id, symbol, decimals, token program, Token-2022 powers, UI multiplier (same as lib/catalogue.ts PRACTICE)
const SPEC = [
  ["sp500", "pSPY", 8, "2022", ["delegate", "pause", "scaled"], 1.00747],
  ["nvidia", "pNVDA", 8, "2022", ["delegate", "pause", "scaled"], 1.00282],
  ["apple", "pAAPL", 8, "2022", ["delegate", "pause", "scaled"], 1],
  ["tesla", "pTSLA", 8, "2022", ["delegate", "pause", "scaled"], 1],
  ["gold", "pXAU", 6, "2022", ["delegate"], 1],
  ["bitcoin", "pBTC", 8, "spl", [], 1],
  ["dollars", "pUSD", 6, "spl", [], 1],
  ["euros", "pEUR", 6, "spl", [], 1],
];

const secret = readEnv().PRACTICE_FAUCET_SECRET_KEY;
if (!secret) throw new Error("PRACTICE_FAUCET_SECRET_KEY is not set. Run: node scripts/setup-keys.mjs");
const conn = await devnet();
const faucet = fromB58(secret);
console.log("devnet confirmed. mint authority and payer:", faucet.publicKey.toBase58(), "holds", (await conn.getBalance(faucet.publicKey)) / 1e9, "SOL");

const out = {};
for (const [basket, symbol, dec, prog, powers, mult] of SPEC) {
  const mint = Keypair.generate();
  const programId = prog === "2022" ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
  const exts = [];
  if (powers.includes("delegate")) exts.push(ExtensionType.PermanentDelegate);
  if (powers.includes("pause")) exts.push(ExtensionType.PausableConfig);
  if (powers.includes("scaled")) exts.push(ExtensionType.ScaledUiAmountConfig);
  const len = prog === "2022" ? getMintLen(exts) : MINT_SIZE;
  const ixs = [SystemProgram.createAccount({ fromPubkey: faucet.publicKey, newAccountPubkey: mint.publicKey, space: len, lamports: await conn.getMinimumBalanceForRentExemption(len), programId })];
  if (powers.includes("delegate")) ixs.push(createInitializePermanentDelegateInstruction(mint.publicKey, faucet.publicKey, programId));
  if (powers.includes("pause")) ixs.push(createInitializePausableConfigInstruction(mint.publicKey, faucet.publicKey, programId));
  if (powers.includes("scaled")) ixs.push(createInitializeScaledUiAmountConfigInstruction(mint.publicKey, faucet.publicKey, mult, programId));
  ixs.push(createInitializeMintInstruction(mint.publicKey, dec, faucet.publicKey, faucet.publicKey, programId));
  const sig = await sendAndConfirmTransaction(conn, new Transaction().add(...ixs), [faucet, mint]);
  out[basket] = mint.publicKey.toBase58();
  console.log(symbol.padEnd(6), out[basket], prog === "2022" ? "Token-2022" : "SPL Token", powers.join("+") || "-", "signature", sig.slice(0, 16) + "...");
}
writeEnv({ PRACTICE_MINTS_JSON: JSON.stringify(out) });
console.log("\nWrote PRACTICE_MINTS_JSON to .env.local. Restart the dev server. Gifts now mint your practice tokens.");
