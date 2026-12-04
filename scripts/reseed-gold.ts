// Re-makes the public "gold gift waiting to be opened" in docs/seed-examples.json (a visitor opened the first one).
//   node node_modules/tsx/dist/cli.mjs scripts/reseed-gold.ts
import fs from "node:fs";
import { Keypair } from "@solana/web3.js";
import { newSeed, seedToFragment } from "../lib/crypto/claim-key";
import { sealNote } from "../lib/crypto/seal";
import { BASE, create, ex } from "./_lib";

const file = new URL("../docs/seed-examples.json", import.meta.url);
const doc = JSON.parse(fs.readFileSync(file, "utf8"));
async function main() {
  const sender = Keypair.generate(), seed = newSeed();
  const note = await sealNote(seed, { to: "you", from: "Keepsake", message: "A practice gift of gold, wrapped for whoever opens it first." });
  const g = await create({ basket: "gold", usd: 20, sender, seed, note });
  const item = { title: "A gold gift waiting to be opened (practice, open it yourself)", basket: "gold", usd: 20, state: "ready", gift: g.gift, link: `${BASE}/g/${g.gift}#${seedToFragment(seed)}`, vault: ex("address", g.gift), created: ex("tx", g.createSig) };
  const i = doc.items.findIndex((x: { basket: string; state: string }) => x.basket === "gold" && x.state === "ready");
  doc.items[i] = item;
  doc.reseededGoldAt = new Date().toISOString();
  fs.writeFileSync(file, JSON.stringify(doc, null, 1) + "\n");
  console.log("new gold gift", g.gift);
}
main().catch((e) => { console.error(e); process.exit(1); });
