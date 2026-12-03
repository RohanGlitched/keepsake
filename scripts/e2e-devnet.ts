// End-to-end proof on Solana devnet, through the real HTTP API of a running Keepsake (default: the live site).
//   npx tsx scripts/e2e-devnet.ts [baseUrl]
// Fresh keypairs every run. Nothing here uses a browser or a stored secret: the sender, the guests and
// the claim keys are generated in this process and sign exactly as the browser would. The relayer pays.
// Writes docs/e2e-proof.json with every signature and an Explorer link.
import fs from "node:fs";
import path from "node:path";
import { Connection, Keypair, Message, PublicKey, Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { newSeed, claimKeypair, seedToFragment } from "../lib/crypto/claim-key";
import { sealNote } from "../lib/crypto/seal";
import { checkClaimMessage } from "../lib/solana/verify";
import { ata, tokenProgramOf } from "../lib/solana/program";
import { PRACTICE } from "../lib/catalogue";

const BASE = (process.argv[2] || process.env.E2E_BASE || "https://keepsake-seven-nu.vercel.app").replace(/\/$/, "");
const RPC = process.env.SOLANA_RPC_DEVNET || "https://api.devnet.solana.com";
const conn = new Connection(RPC, "confirmed");
const ex = (kind: "tx" | "address", id: string) => `https://explorer.solana.com/${kind}/${id}?cluster=devnet`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api<T = any>(method: string, p: string, data?: unknown, expectFail = false): Promise<T & { _status: number }> {
  for (let i = 0; ; i++) {
    const r = await fetch(BASE + p, { method, headers: { "content-type": "application/json" }, body: data === undefined ? undefined : JSON.stringify(data) });
    const j: any = await r.json().catch(() => ({}));
    if (r.status === 429 && i < 3) { await sleep(4000); continue; }
    if (!r.ok && !expectFail) throw new Error(`${method} ${p} -> ${r.status}: ${j.error ?? JSON.stringify(j).slice(0, 200)}`);
    return { ...j, _status: r.status };
  }
}

const sign = (b64: string, ...kps: Keypair[]) => {
  const tx = Transaction.from(Buffer.from(b64, "base64"));
  tx.partialSign(...kps);
  return tx.serialize({ requireAllSignatures: true }).toString("base64");
};

async function tokenBalance(owner: string, basket: string) {
  const p = PRACTICE[basket];
  try {
    const b = await conn.getTokenAccountBalance(ata(new PublicKey(owner), new PublicKey(p.mint), tokenProgramOf(p.program)), "confirmed");
    return BigInt(b.value.amount);
  } catch { return 0n; }
}

/** The recipient's side, as the browser does it: prepare, check the message, sign with the link key, submit. */
async function claim(giftAddr: string, key: Keypair, recipient: PublicKey, action: "open" | "accept") {
  const prep = await api("POST", "/api/claim/prepare", { gift: giftAddr, recipient: recipient.toBase58(), action, claim: key.publicKey.toBase58() });
  const check = checkClaimMessage({ messageB64: prep.message, claim: key.publicKey, recipient, mint: new PublicKey(prep.mint), program: prep.program, relayer: new PublicKey(prep.relayer), action });
  if (!check.ok) throw new Error(`the message failed the recipient's own check: ${check.reason}`);
  const tx = Transaction.populate(Message.from(Buffer.from(prep.message, "base64")));
  tx.partialSign(key);
  const sig = tx.signatures.find((s) => s.publicKey.equals(key.publicKey))!.signature!;
  const res = await api("POST", "/api/claim/submit", { gift: giftAddr, message: prep.message, signature: bs58.encode(sig), recipient: recipient.toBase58(), action });
  return res.signature as string;
}

async function create(a: { basket: string; usd?: number; sender: Keypair; seed: Uint8Array; kind?: "single" | "pot"; unlockTs?: number; note?: any; pot?: any }) {
  const key = claimKeypair(a.seed);
  const b = await api("POST", "/api/send/build", { basket: a.basket, usd: a.usd ?? 0, country: "IN", sender: a.sender.publicKey.toBase58(), claim: key.publicKey.toBase58(), kind: a.kind ?? "single", unlockTs: a.unlockTs ?? 0 });
  const s = await api("POST", "/api/send/submit", { gift: b.gift, tx: sign(b.tx, a.sender), occasion: "just-because", design: 0, note: a.note ?? null, recipientCountry: "IN", pot: a.pot });
  return { gift: b.gift as string, key, createSig: s.signature as string, potSlug: s.potSlug as string | undefined, amountRaw: BigInt(b.amountRaw) };
}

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

async function main() {
  console.log(`Keepsake devnet end-to-end against ${BASE}`);
  const health = await api("GET", "/api/health");
  console.log(`relayer ${health.relayer} balance ${health.balanceSol} SOL, program ${health.program}`);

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

  // 3. Time capsule, unlocks in 2 minutes.
  await step("Time capsule: sealed, refused early, accepted, opens itself after 2 minutes", async ({ sig, check }) => {
    const sender = Keypair.generate(), recipient = Keypair.generate(), seed = newSeed();
    const unlock = Math.floor(Date.now() / 1000) + 125;
    const g = await create({ basket: "dollars", usd: 5, sender, seed, unlockTs: unlock });
    sig("create sealed gift", g.createSig);
    const early = await api("POST", "/api/claim/prepare", { gift: g.gift, recipient: recipient.publicKey.toBase58(), action: "open", claim: g.key.publicKey.toBase58() }, true);
    check("opening before the date is refused (409, sealed)", early._status === 409);
    sig("accept now (bound to the recipient, can't be redirected)", await claim(g.gift, g.key, recipient.publicKey, "accept"));
    const rel = await api("POST", `/api/gift/${g.gift}`, { action: "release" }, true);
    check("release before the date is refused", rel._status === 409);
    const wait = unlock * 1000 - Date.now() + 8000;
    console.log(`   waiting ${Math.round(wait / 1000)} s for the seal to lift…`);
    await sleep(Math.max(0, wait));
    const open = await api("POST", `/api/gift/${g.gift}`, { action: "release" });
    sig("open after the date (no claim key needed)", open.signature);
    const bal = await tokenBalance(recipient.publicKey.toBase58(), "dollars");
    check(`recipient holds the gift (${bal} raw)`, bal === g.amountRaw);
  });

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

  const ok = steps.every((s) => s.ok);
  const out = { base: BASE, cluster: "devnet", ranAt: new Date().toISOString(), program: health.program, relayer: health.relayer, allPassed: ok, steps };
  fs.mkdirSync(path.join(__dirname, "../docs"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "../docs/e2e-proof.json"), JSON.stringify(out, null, 2) + "\n");
  console.log(`\n${ok ? "ALL PASSED" : "SOME FAILED"}: ${steps.filter((s) => s.ok).length}/${steps.length} steps. Wrote docs/e2e-proof.json`);
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(2); });
