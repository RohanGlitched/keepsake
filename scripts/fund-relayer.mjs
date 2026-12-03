// Tops up the relayer's devnet SOL. Devnet only: refuses to sign unless the RPC's genesis hash is devnet's.
//   node scripts/fund-relayer.mjs [sol=1]                         airdrop from the public devnet faucet
//   node scripts/fund-relayer.mjs 0.5 --from <keypair.json>       transfer from a funded devnet keypair file
// The relayer is read from RELAYER_SECRET_KEY in .env.local (make it with scripts/setup-keys.mjs).
import fs from "node:fs";
import { Keypair, LAMPORTS_PER_SOL, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { devnet, fromB58, readEnv } from "./lib-env.mjs";

const args = process.argv.slice(2);
const fromIdx = args.indexOf("--from");
const keyPath = fromIdx >= 0 ? args[fromIdx + 1] : null;
const sol = Number(args.find((a, i) => !a.startsWith("--") && i !== fromIdx + 1)) || 1;
const secret = readEnv().RELAYER_SECRET_KEY;
if (!secret) throw new Error("RELAYER_SECRET_KEY is not set. Run: node scripts/setup-keys.mjs");
const conn = await devnet();
const relayer = fromB58(secret).publicKey;
console.log("devnet confirmed. relayer", relayer.toBase58(), "holds", (await conn.getBalance(relayer)) / LAMPORTS_PER_SOL, "SOL");

if (keyPath) {
  const from = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(keyPath, "utf8"))));
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: from.publicKey, toPubkey: relayer, lamports: Math.round(sol * LAMPORTS_PER_SOL) }));
  const sig = await sendAndConfirmTransaction(conn, tx, [from]);
  console.log("sent", sol, "SOL from", from.publicKey.toBase58(), "signature", sig);
} else {
  try {
    const sig = await conn.requestAirdrop(relayer, Math.min(sol, 2) * LAMPORTS_PER_SOL);
    await conn.confirmTransaction(sig, "confirmed");
    console.log("airdropped", Math.min(sol, 2), "SOL, signature", sig);
  } catch (e) {
    console.log("airdrop failed (the public RPC faucet is often closed or rate limited):", String(e.message ?? e).slice(0, 120));
    console.log("use the web faucet at https://faucet.solana.com for", relayer.toBase58(), "or pass --from <funded-keypair.json>");
    process.exitCode = 1;
  }
}
console.log("relayer now holds", (await conn.getBalance(relayer)) / LAMPORTS_PER_SOL, "SOL");
