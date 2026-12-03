// Makes the two devnet keypairs the server needs and writes them to .env.local (gitignored).
//   node scripts/setup-keys.mjs            make the keys, write .env.local, try a 1 SOL devnet airdrop to the relayer
//   node scripts/setup-keys.mjs --no-airdrop
//
// RELAYER_SECRET_KEY        pays fees and rent for gifts, so senders and recipients never need SOL
// PRACTICE_FAUCET_SECRET_KEY  is the mint authority of the practice tokens (see scripts/create-practice-mints.mjs)
//
// Keys are saved in ~/.long-tail/keepsake/ (outside the repo). Only public keys are printed. Devnet only.
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { b58, devnet, keypair, writeEnv, KEY_DIR } from "./lib-env.mjs";

const conn = await devnet();
const relayer = keypair("relayer");
const faucet = keypair("faucet");
writeEnv({
  RELAYER_SECRET_KEY: b58(relayer),
  PRACTICE_FAUCET_SECRET_KEY: b58(faucet),
  NEXT_PUBLIC_RELAYER_PUBKEY: relayer.publicKey.toBase58(),
});
console.log("devnet confirmed. keys saved in", KEY_DIR, "and written to .env.local");
console.log("relayer", relayer.publicKey.toBase58());
console.log("faucet ", faucet.publicKey.toBase58());

async function bal(k) { return (await conn.getBalance(k.publicKey)) / LAMPORTS_PER_SOL; }
if (!process.argv.includes("--no-airdrop")) {
  for (const [name, kp, sol] of [["relayer", relayer, 1], ["faucet", faucet, 0.2]]) {
    if ((await bal(kp)) >= sol * 0.9) { console.log(name, "already holds", await bal(kp), "SOL"); continue; }
    try {
      const sig = await conn.requestAirdrop(kp.publicKey, sol * LAMPORTS_PER_SOL);
      await conn.confirmTransaction(sig, "confirmed");
      console.log(name, "airdropped", sol, "SOL");
    } catch (e) {
      console.log(name, "airdrop failed (the public RPC faucet is often closed or rate limited):", String(e.message ?? e).slice(0, 120));
      console.log("  get devnet SOL from the web faucet at https://faucet.solana.com for", kp.publicKey.toBase58(), "or run: node scripts/fund-relayer.mjs 0.5 --from <funded-keypair.json>");
    }
  }
}
console.log("balances: relayer", await bal(relayer), "SOL, faucet", await bal(faucet), "SOL. New gifts pause when the relayer is under 0.03 SOL.");
