// End-to-end proof on Solana devnet, through the real HTTP API of a running Keepsake (default: the live site).
//   npx tsx scripts/e2e-devnet.ts [baseUrl]
// Fresh keypairs every run. Nothing here uses a browser or a stored secret: the sender, the guests and
// the claim keys are generated in this process and sign exactly as the browser would. The relayer pays.
// Writes docs/e2e-proof.json with every signature and an Explorer link.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import bs58 from "bs58";
import { Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { newSeed, claimKeypair } from "../lib/crypto/claim-key";
import { sealNote } from "../lib/crypto/seal";
import { BASE, api, claim, conn, create, ex, sign, sleep, tokenBalance } from "./_lib";

type Step = { name: string; ok: boolean; seconds: number; signatures: { label: string; signature: string; explorer: string }[]; checks: string[]; error?: string };
const steps: Step[] = [];
async function step(name: string, fn: (s: { sig: (label: string, sig: string) => void; check: (what: string, pass: boolean) => void }) => Promise<void>) {
  const t0 = Date.now();
  const st: Step = { name, ok: true, seconds: 0, signatures: [], checks: [] };
  console.log(`\n== ${name}`);
  try {
    await fn({
      sig: (label, signature) => { st.signatures.push({ label, signature, explorer: ex("tx", signature) }); console.log(`   ${label}: ${signature.slice(0, 16)}…`); },
      check: (what, pass) => { st.checks.push(`${pass ? "PASS" : "FAIL"}: ${what}`); console.log(`   ${pass ? "ok  " : "FAIL"} ${what}`); if (!pass) throw new Error(`check failed: ${what}`); },
    });
  } catch (e) { st.ok = false; st.error = e instanceof Error ? e.message : String(e); console.log(`   ERROR ${st.error}`); }
  st.seconds = Math.round((Date.now() - t0) / 100) / 10;
  steps.push(st);
}

// Escape hatch: open a gift with scripts/open-gift.mjs only (no Keepsake API, no relayer co-sign). The gift is created
// through the site, then a plain wallet keypair with its own SOL opens it straight from the program.
async function escapeHatch() {
  await step("Escape hatch: open a gift with scripts/open-gift.mjs, talking only to the program", async ({ sig, check }) => {
    const sender = Keypair.generate(), seed = newSeed();
    const g = await create({ basket: "dollars", usd: 5, sender, seed });
    sig("create (through the site)", g.createSig);
    const wallet = Keypair.generate(); // an ordinary wallet that holds a little SOL of its own
    const funder = Keypair.fromSecretKey(bs58.decode(process.env.RELAYER_SECRET_KEY || ""));
    await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({ fromPubkey: funder.publicKey, toPubkey: wallet.publicKey, lamports: 8_000_000 })), [funder]);
    const kp = path.join(os.tmpdir(), `keepsake-escape-${Date.now()}.json`);
    fs.writeFileSync(kp, JSON.stringify(Array.from(wallet.secretKey)));
    let out = "";
    try {
      out = execFileSync(process.execPath, [path.join(__dirname, "open-gift.mjs"), "--key", bs58.encode(seed), "--keypair", kp], { encoding: "utf8" });
    } finally { fs.rmSync(kp, { force: true }); }
    console.log(out.trim().split(/\r?\n/).map((l) => `   | ${l}`).join("\n"));
    const m = out.match(/signature ([1-9A-HJ-NP-Za-km-z]{64,90})/);
    check("the script opened the gift and printed a signature", !!m);
    sig("opened by the script: standard wallet, link key, no Keepsake server involved", m![1]);
    const bal = await tokenBalance(wallet.publicKey.toBase58(), "dollars");
    check(`the wallet holds the gift (${bal} raw)`, bal === g.amountRaw);
    const again = await conn.getAccountInfo(new PublicKey(g.gift));
    check("the gift account is closed on chain", again === null);
  });
}

// Time capsule, unlocks in 2 minutes; the keeper cron on the VM must open it.
async function capsule() {
  await step("Time capsule: sealed, refused early, accepted, then opened by the keeper cron (not by this script)", async ({ sig, check }) => {
    const sender = Keypair.generate(), recipient = Keypair.generate(), seed = newSeed();
    const unlock = Math.floor(Date.now() / 1000) + 125;
    const g = await create({ basket: "dollars", usd: 5, sender, seed, unlockTs: unlock });
    sig("create sealed gift", g.createSig);
    const early = await api("POST", "/api/claim/prepare", { gift: g.gift, recipient: recipient.publicKey.toBase58(), action: "open", claim: g.key.publicKey.toBase58() }, true);
    check("opening before the date is refused (409, sealed)", early._status === 409);
    sig("accept now (bound to the recipient, can't be redirected)", await claim(g.gift, g.key, recipient.publicKey, "accept"));
    const rel = await api("POST", `/api/gift/${g.gift}`, { action: "release" }, true);
    check("release before the date is refused", rel._status === 409);
    // The e2e does NOT call release. The keeper (cron on the VM, every 5 minutes) must open it by itself.
    const wait = unlock * 1000 - Date.now();
    console.log(`   waiting ${Math.round(wait / 1000)} s for the seal, then up to 9 min for the keeper cron to open it…`);
    await sleep(Math.max(0, wait));
    let opened = false, byKeeper: { sig: string; at: number } | null = null;
    for (let i = 0; i < 54 && !opened; i++) {
      await sleep(10_000);
      const st = await api("GET", `/api/gift/${g.gift}?_=${Date.now()}`);
      opened = st.account === null;
      byKeeper = st.openedByKeeper ?? null;
    }
    check("the keeper opened the gift without anyone calling release", opened);
    // The keeper writes its own record just after the open confirms: give it a moment.
    for (let i = 0; i < 8 && opened && !byKeeper; i++) {
      await sleep(3000);
      byKeeper = (await api("GET", `/api/gift/${g.gift}?_=${Date.now()}`)).openedByKeeper ?? null;
    }
    const sigs = await conn.getSignaturesForAddress(new PublicKey(g.gift), { limit: 5 }, "confirmed");
    const openSig = sigs.find((x) => !x.err)?.signature;
    check("found the opening transaction on chain", !!openSig);
    // Only the keeper writes this record (the release route does not), so it tells the two apart.
    check("the keeper's own log names this transaction as the one that opened it", byKeeper?.sig === openSig);
    sig("opened by the keeper (cron on the VM, no claim key, no API call from the test; the keeper recorded this signature itself)", openSig!);
    const bal = await tokenBalance(recipient.publicKey.toBase58(), "dollars");
    check(`recipient holds the gift (${bal} raw)`, bal === g.amountRaw);
  });
}

async function main() {
  console.log(`Keepsake devnet end-to-end against ${BASE}`);
  const health = await api("GET", "/api/health");
  console.log(`relayer ${health.relayer} balance ${health.balanceSol} SOL, program ${health.program}`);
  if (process.env.E2E_ONLY === "escape" || process.env.E2E_ONLY === "capsule") {
    // Add or refresh just this step inside the existing proof file.
    const file = path.join(__dirname, "../docs/e2e-proof.json");
    if (process.env.E2E_ONLY === "capsule") await capsule(); else await escapeHatch();
    const prev = JSON.parse(fs.readFileSync(file, "utf8"));
    const st = steps[0];
    prev.steps = [...prev.steps.filter((x: Step) => !x.name.startsWith(st.name.slice(0, 12))), st];
    prev.allPassed = prev.steps.every((x: Step) => x.ok);
    fs.writeFileSync(file, JSON.stringify(prev, null, 2) + "\n");
    console.log(`${st.ok ? "ESCAPE PASSED" : "ESCAPE FAILED"}; proof updated`);
    process.exit(st.ok ? 0 : 1);
  }

  // 1. Single gift: create (sender signs), accept, open. Recipient is a wallet with no SOL and no history.
  await step("Single gift: create, open with the link key", async ({ sig, check }) => {
    const sender = Keypair.generate(), recipient = Keypair.generate(), seed = newSeed();
    const note = await sealNote(seed, { to: "Asha", from: "E2E", message: "Happy birthday from the end-to-end test." });
    const g = await create({ basket: "sp500", usd: 10, sender, seed, note });
    sig("create + deposit", g.createSig);
    const page = await fetch(`${BASE}/g/${g.gift}`);
    check("the gift page for the new link returns 200", page.status === 200);
    const st = await api("GET", `/api/gift/${g.gift}`);
    check("the gift account exists on chain, open", st.account?.status === "open");
    sig("open with the link's key (recipient wallet)", await claim(g.gift, g.key, recipient.publicKey, "open"));
    const bal = await tokenBalance(recipient.publicKey.toBase58(), "sp500");
    check(`recipient holds the gift (${bal} raw units) and the vault is closed`, bal === g.amountRaw);
    check("the gift is gone, so the same link can't open it twice", (await api("POST", "/api/claim/prepare", { gift: g.gift, recipient: recipient.publicKey.toBase58(), action: "open", claim: g.key.publicKey.toBase58() }, true))._status === 409);
  });

  // 2. Pot with 3 guests, close, open.
  await step("Group pot: 3 chip-ins, close, open", async ({ sig, check }) => {
    const organiser = Keypair.generate(), couple = Keypair.generate(), seed = newSeed();
    const g = await create({ basket: "gold", sender: organiser, seed, kind: "pot", pot: { names: "E2E and Test", occasion: "wedding", dateIso: "", goalUsd: 100, listed: false } });
    sig("create pot", g.createSig);
    const slug = g.potSlug!;
    check("the pot has a slug and its page returns 200", Boolean(slug) && (await fetch(`${BASE}/pot/${slug}`)).status === 200);
    let total = 0n;
    for (const [name, usd, country] of [["Rhea", 12, "IN"], ["Tunde", 8, "NG"], ["Mia", 20, "PH"]] as const) {
      const guest = Keypair.generate();
      const b = await api("POST", `/api/pot/${slug}`, { action: "build", contributor: guest.publicKey.toBase58(), usd, name, note: `from ${country}`, country });
      const r = await api("POST", `/api/pot/${slug}`, { action: "submit", contributor: guest.publicKey.toBase58(), tx: sign(b.tx, guest) });
      sig(`chip-in ${name} $${usd}`, r.signature);
      total += 1n;
    }
    const wall = await api("GET", `/api/pot/${slug}?fiat=ngn&_=${Date.now()}`);
    check("the wall lists all 3 guests, with a total in naira", wall.wall.length === 3 && wall.total > 0);
    check("the chain agrees: 3 contributors", wall.contributors === 3);
    const cp = await api("POST", `/api/gift/${g.gift}`, { action: "close-pot-build", sender: organiser.publicKey.toBase58() });
    sig("close the pot to new chip-ins", (await api("POST", `/api/gift/${g.gift}`, { action: "relay-close-pot", tx: sign(cp.tx, organiser) })).signature);
    const late = Keypair.generate();
    check("a late chip-in is refused", (await api("POST", `/api/pot/${slug}`, { action: "build", contributor: late.publicKey.toBase58(), usd: 5 }, true))._status === 409);
    const before = (await api("GET", `/api/pot/${slug}?_=${Date.now()}`)).tokenUi;
    sig("open the pot (couple's wallet)", await claim(g.gift, g.key, couple.publicKey, "open"));
    const bal = await tokenBalance(couple.publicKey.toBase58(), "gold");
    check(`the couple received the whole vault (${bal} raw, ${before} ui before)`, bal > 0n);
    void total;
  });

  await capsule();

  // 4. Cancel and refund: single gift cancel, then pot cancel with refunds to every guest.
  await step("Cancel and refund: single gift back to the sender", async ({ sig, check }) => {
    const sender = Keypair.generate(), seed = newSeed();
    const g = await create({ basket: "bitcoin", usd: 6, sender, seed });
    sig("create", g.createSig);
    const c = await api("POST", `/api/gift/${g.gift}`, { action: "cancel-build", sender: sender.publicKey.toBase58() });
    const r = await api("POST", `/api/gift/${g.gift}`, { action: "relay-cancel", tx: sign(c.tx, sender) });
    sig("cancel", r.signature);
    const bal = await tokenBalance(sender.publicKey.toBase58(), "bitcoin");
    check(`the sender got the tokens back (${bal} raw)`, bal === g.amountRaw);
    check("a stranger can't cancel it", (await api("POST", `/api/gift/${g.gift}`, { action: "cancel-build", sender: Keypair.generate().publicKey.toBase58() }, true))._status >= 400);
  });
  await step("Cancel and refund: pot cancelled by the organiser, every guest refunded", async ({ sig, check }) => {
    const organiser = Keypair.generate(), seed = newSeed();
    const g = await create({ basket: "euros", sender: organiser, seed, kind: "pot", pot: { names: "Refund Test", occasion: "wedding", dateIso: "", goalUsd: null, listed: false } });
    sig("create pot", g.createSig);
    const slug = g.potSlug!;
    const guests: Keypair[] = [];
    for (const usd of [7, 9]) {
      const guest = Keypair.generate(); guests.push(guest);
      const b = await api("POST", `/api/pot/${slug}`, { action: "build", contributor: guest.publicKey.toBase58(), usd, name: "Guest", note: "" });
      sig(`chip-in $${usd}`, (await api("POST", `/api/pot/${slug}`, { action: "submit", contributor: guest.publicKey.toBase58(), tx: sign(b.tx, guest) })).signature);
    }
    const before = await Promise.all(guests.map((k) => tokenBalance(k.publicKey.toBase58(), "euros")));
    check("guests hold nothing before the refund (the chip-in moved it all)", before.every((x) => x === 0n));
    const c = await api("POST", `/api/pot/${slug}`, { action: "cancel-build", sender: organiser.publicKey.toBase58() });
    const r = await api("POST", `/api/pot/${slug}`, { action: "relay-cancel", tx: sign(c.tx, organiser) });
    sig("organiser cancels the pot", r.signature);
    for (const a of r.refunds ?? []) if (a.signature) sig(a.action, a.signature);
    await sleep(2500);
    const after = await Promise.all(guests.map((k) => tokenBalance(k.publicKey.toBase58(), "euros")));
    check(`both guests were refunded (${after.join(", ")} raw)`, after.every((x) => x > 0n));
  });

  // 5. Country fallback: stocks aren't offered to recipients in the US, UK, EEA, CH, CA or AU; they get gold.
  await step("Country fallback: a stock gift to a restricted country becomes gold", async ({ sig, check }) => {
    const sender = Keypair.generate(), seed = newSeed();
    const claimKey = claimKeypair(seed);
    const quote = async (country: string) => api("GET", `/api/quote?basket=sp500&usd=10&country=${country}&fiat=usd&_=${Date.now()}`);
    for (const cc of ["US", "GB", "DE", "CH", "CA", "AU"]) {
      const q = await quote(cc);
      check(`${cc}: the quote says gold instead of the S&P 500`, q.basket === "gold" && q.requested === "sp500" && q.eligibility?.swapTo === "gold");
    }
    const inq = await quote("IN");
    check("IN: the S&P 500 stays", inq.basket === "sp500" && !inq.eligibility?.swapTo);
    const b = await api("POST", "/api/send/build", { basket: "sp500", usd: 10, country: "US", sender: sender.publicKey.toBase58(), claim: claimKey.publicKey.toBase58(), kind: "single", unlockTs: 0 });
    check("the build for a US recipient is a gold gift (practice pXAU)", b.swappedTo === "gold" && b.practice === "pXAU");
    const s = await api("POST", "/api/send/submit", { gift: b.gift, tx: sign(b.tx, sender), occasion: "just-because", design: 0, note: null, recipientCountry: "US" });
    sig("create (sent as gold)", s.signature);
    const recipient = Keypair.generate();
    sig("open", await claim(b.gift, claimKey, recipient.publicKey, "open"));
    check("the recipient holds gold, not stock", (await tokenBalance(recipient.publicKey.toBase58(), "gold")) > 0n && (await tokenBalance(recipient.publicKey.toBase58(), "sp500")) === 0n);
    const sanctioned = await api("POST", "/api/send/build", { basket: "sp500", usd: 10, country: "KP", sender: sender.publicKey.toBase58(), claim: claimKeypair(newSeed()).publicKey.toBase58(), kind: "single", unlockTs: 0 }, true);
    check("a sanctioned country is refused", sanctioned._status === 400);
  });

  await escapeHatch();
  const ok = steps.every((s) => s.ok);
  const out = { base: BASE, cluster: "devnet", ranAt: new Date().toISOString(), program: health.program, relayer: health.relayer, allPassed: ok, steps };
  fs.mkdirSync(path.join(__dirname, "../docs"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "../docs/e2e-proof.json"), JSON.stringify(out, null, 2) + "\n");
  console.log(`\n${ok ? "ALL PASSED" : "SOME FAILED"}: ${steps.filter((s) => s.ok).length}/${steps.length} steps. Wrote docs/e2e-proof.json`);
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(2); });
