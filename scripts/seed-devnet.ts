// Seeds real, persisted devnet examples through the live API, for the landing page's proof band:
// a birthday gift that was opened, a gift left unopened for visitors to try, a one-year time capsule,
// a cancelled gift, and a wedding pot with guests from five countries. Practice tokens, devnet.
//   npx tsx scripts/seed-devnet.ts [baseUrl]
// Writes docs/seed-examples.json (public: Explorer links and the practice links) and, outside the repo,
// ~/.long-tail/keepsake/seed-secrets.json (the pot organiser's key, so the pot can be closed or opened later).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import bs58 from "bs58";
import { Keypair } from "@solana/web3.js";
import { newSeed, seedToFragment } from "../lib/crypto/claim-key";
import { sealNote } from "../lib/crypto/seal";
import { BASE, api, claim, create, ex, sign } from "./_lib";

type Item = Record<string, unknown>;
const items: Item[] = [];
const secrets: Record<string, unknown> = {};
const link = (gift: string, seed: Uint8Array) => `${BASE}/g/${gift}#${seedToFragment(seed)}`;

async function main() {
  // 1. Opened birthday gift.
  {
    const sender = Keypair.generate(), seed = newSeed(), recipient = Keypair.generate();
    const note = await sealNote(seed, { to: "Asha", from: "Dev", message: "Happy birthday! A small slice of the S&P 500 for you." });
    const g = await create({ basket: "sp500", usd: 15, sender, seed, note });
    const openSig = await claim(g.gift, g.key, recipient.publicKey, "open");
    items.push({ title: "A birthday gift, opened", basket: "sp500", usd: 15, state: "opened", gift: g.gift, page: `${BASE}/g/${g.gift}`, vault: ex("address", g.gift), created: ex("tx", g.createSig), opened: ex("tx", openSig), recipientWallet: ex("address", recipient.publicKey.toBase58()) });
  }
  // 2. A gift left unopened for visitors to try (practice, public on purpose).
  {
    const sender = Keypair.generate(), seed = newSeed();
    const note = await sealNote(seed, { to: "you", from: "Keepsake", message: "A practice gift of gold, wrapped for whoever opens it first." });
    const g = await create({ basket: "gold", usd: 20, sender, seed, note });
    items.push({ title: "A gold gift waiting to be opened (practice, open it yourself)", basket: "gold", usd: 20, state: "ready", gift: g.gift, link: link(g.gift, seed), vault: ex("address", g.gift), created: ex("tx", g.createSig) });
  }
  // 3. A one-year time capsule.
  {
    const sender = Keypair.generate(), seed = newSeed();
    const unlockTs = Math.floor(Date.now() / 1000) + 365 * 86400;
    const note = await sealNote(seed, { to: "Future me", from: "Today", message: "Sealed for a year. Open me then." });
    const g = await create({ basket: "dollars", usd: 10, sender, seed, unlockTs, note });
    items.push({ title: "A time capsule sealed for a year", basket: "dollars", usd: 10, state: "sealed", unlockAt: new Date(unlockTs * 1000).toISOString(), gift: g.gift, link: link(g.gift, seed), vault: ex("address", g.gift), created: ex("tx", g.createSig) });
  }
  // 4. A cancelled gift, refunded to the sender.
  {
    const sender = Keypair.generate(), seed = newSeed();
    const g = await create({ basket: "bitcoin", usd: 8, sender, seed });
    const c = await api("POST", `/api/gift/${g.gift}`, { action: "cancel-build", sender: sender.publicKey.toBase58() });
    const r = await api("POST", `/api/gift/${g.gift}`, { action: "relay-cancel", tx: sign(c.tx, sender) });
    items.push({ title: "A gift the sender took back", basket: "bitcoin", usd: 8, state: "cancelled", gift: g.gift, page: `${BASE}/g/${g.gift}`, created: ex("tx", g.createSig), cancelled: ex("tx", r.signature) });
  }
  // 5. A wedding pot with guests in five currencies, left open.
  {
    const organiser = Keypair.generate(), seed = newSeed();
    const g = await create({ basket: "gold", sender: organiser, seed, kind: "pot", pot: { names: "Priya and Arjun", occasion: "wedding", dateIso: "", goalUsd: 300, listed: true } });
    const chips: Item[] = [];
    for (const [name, usd, country, note] of [["Rhea", 25, "IN", "Congratulations, you two!"], ["Tunde", 20, "NG", "From Lagos with love."], ["Mia", 15, "PH", "Maraming salamat!"], ["Jonas", 30, "DE", "Alles Gute!"], ["Sofia", 20, "BR", "Felicidades!"]] as const) {
      const guest = Keypair.generate();
      const b = await api("POST", `/api/pot/${g.potSlug}`, { action: "build", contributor: guest.publicKey.toBase58(), usd, name, note, country });
      const r = await api("POST", `/api/pot/${g.potSlug}`, { action: "submit", contributor: guest.publicKey.toBase58(), tx: sign(b.tx, guest) });
      chips.push({ guest: name, country, usd, tx: ex("tx", r.signature) });
    }
    secrets.pot = { slug: g.potSlug, gift: g.gift, organiserSecretKey: bs58.encode(organiser.secretKey), claimSeed: seedToFragment(seed) };
    items.push({ title: "A wedding pot with guests in five countries", basket: "gold", state: "open", slug: g.potSlug, page: `${BASE}/pot/${g.potSlug}`, vault: ex("address", g.gift), created: ex("tx", g.createSig), chips });
  }
  const out = { base: BASE, cluster: "devnet", seededAt: new Date().toISOString(), note: "Practice gifts on Solana devnet. Practice tokens have no market value. The unopened links are public on purpose.", items };
  fs.mkdirSync(path.join(__dirname, "../docs"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "../docs/seed-examples.json"), JSON.stringify(out, null, 2) + "\n");
  const dir = path.join(os.homedir(), ".long-tail", "keepsake");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "seed-secrets.json"), JSON.stringify(secrets, null, 2));
  console.log(`Seeded ${items.length} examples. Wrote docs/seed-examples.json`);
}
main().catch((e) => { console.error(e); process.exit(1); });
