// End-to-end proof of the Keepsake Solana Actions with EXTERNAL signers, on DEVNET, against a running site (default: the live one).
//   fresh keypairs, none of them a Keepsake key (organiser, guest 1, guest 2):
//   1. organiser makes a pot and a single gift through the normal create flow (build -> sign -> submit);
//   2. GET the pot Blink, validate it against the Actions spec, check the headers and OPTIONS;
//   3. guest 1 POSTs the pot Blink, signs, sends and confirms; POSTs links.next; the wall and the total change;
//   4. guest 2 does the same through the Solana Pay path (decode the solana: URL, GET for label + icon, POST {account});
//   5. gift Blink: sealed card shows no key, a stranger's top-up is refused, the sender tops up and cancels, both signed and confirmed.
// Writes docs/actions-e2e-proof.json (public keys, signatures, Explorer links with cluster=devnet). No secret is written or printed.
// DEVNET ONLY: the RPC's genesis hash is checked before anything is signed. Nothing is ever signed or sent on mainnet.
// Usage: SITE=https://keepsake-seven-nu.vercel.app npx tsx scripts/actions-e2e.ts
import { writeFileSync } from "node:fs";
import path from "node:path";
import { Connection, Keypair, Transaction } from "@solana/web3.js";
import { DEVNET_ID, validateAction, validateHeaders, validatePost } from "../lib/actions";

const SITE = (process.env.SITE || "https://keepsake-seven-nu.vercel.app").replace(/\/$/, "");
const RPC = process.env.SOLANA_RPC_DEVNET || "https://api.devnet.solana.com";
const ex = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
const exAddr = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Json = Record<string, any>;
async function call(url: string, init?: RequestInit) {
  const r = await fetch(url, init);
  const text = await r.text();
  let body: Json = {};
  try { body = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, body, headers: r.headers, text };
}
const post = (url: string, b: unknown) => call(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
const must = (cond: unknown, msg: string) => { if (!cond) throw new Error(msg); };

async function main() {
  const conn = new Connection(RPC, "confirmed");
  must((await conn.getGenesisHash()).startsWith("EtWTRABZaYq6iMfeYKouRu166VU2xqa1"), `refusing: ${RPC} is not devnet`);
  const organiser = Keypair.generate(), claimPot = Keypair.generate(), claimGift = Keypair.generate(), guest1 = Keypair.generate(), guest2 = Keypair.generate();
  const proof: Json = {
    label: "Keepsake Solana Actions end to end, external signers, devnet", at: new Date().toISOString(), site: SITE, cluster: "devnet", chain: DEVNET_ID,
    signers: { organiser: organiser.publicKey.toBase58(), guest1: guest1.publicKey.toBase58(), guest2: guest2.publicKey.toBase58() },
    signerNote: "Fresh keypairs made for this run. None is a Keepsake key, the relayer or the practice faucet; they hold no SOL. The fee wallet pays the network fee.",
    steps: [],
  };
  const step = (o: Json) => { proof.steps.push(o); console.log(o.step, o.explorer ?? ""); };

  async function signAndSend(label: string, b64: string, who: Keypair) {
    must((await conn.getGenesisHash()).startsWith("EtWTRABZaYq6iMfeYKouRu166VU2xqa1"), "not devnet");
    const tx = Transaction.from(Buffer.from(b64, "base64"));
    tx.partialSign(who);
    const sig = await conn.sendRawTransaction(tx.serialize());
    const bh = await conn.getLatestBlockhash();
    const res = await conn.confirmTransaction({ signature: sig, ...bh }, "confirmed");
    must(!res.value.err, `${label} failed on chain: ${JSON.stringify(res.value.err)}`);
    return { sig, feePayer: tx.feePayer?.toBase58() };
  }
  const hdr = (h: Headers) => ({ "x-action-version": h.get("x-action-version"), "x-blockchain-ids": h.get("x-blockchain-ids"), cors: h.get("access-control-allow-origin") });

  // 1. the organiser makes a pot and a single gift through the normal flow
  // Build, sign, then POST the app's own submit route (it sends the tx and indexes the gift).
  const create = async (kind: "pot" | "single", claim: Keypair, pot?: Json) => {
    const built = await post(`${SITE}/api/send/build`, { basket: "gold", usd: 10, country: "IN", sender: organiser.publicKey.toBase58(), claim: claim.publicKey.toBase58(), kind, unlockTs: Math.floor(Date.now() / 1000) + 30 * 86400 });
    must(built.status === 200, `build ${kind}: ${built.status} ${built.text.slice(0, 200)}`);
    const tx = Transaction.from(Buffer.from(built.body.tx, "base64"));
    tx.partialSign(organiser);
    const sub = await post(`${SITE}/api/send/submit`, { gift: built.body.gift, tx: tx.serialize().toString("base64"), occasion: "other", pot });
    must(sub.status === 200, `submit ${kind}: ${sub.status} ${sub.text.slice(0, 200)}`);
    return { gift: built.body.gift as string, sig: sub.body.signature as string, potSlug: sub.body.potSlug as string | undefined };
  };
  const potC = await create("pot", claimPot, { names: "Actions e2e test pot", occasion: "other", dateIso: "", goalUsd: 100, listed: false });
  const giftC = await create("single", claimGift);
  must(potC.potSlug, "no pot slug");
  const slug = potC.potSlug!;
  step({ step: "1a. organiser creates a pot through the app (relayer pays)", signature: potC.sig, explorer: ex(potC.sig), gift: potC.gift, giftExplorer: exAddr(potC.gift), potSlug: slug });
  step({ step: "1b. organiser creates a single gift through the app", signature: giftC.sig, explorer: ex(giftC.sig), gift: giftC.gift, giftExplorer: exAddr(giftC.gift) });

  // 2. the pot Blink GET
  const potUrl = `${SITE}/api/actions/pot/${slug}`;
  const opt = await call(potUrl, { method: "OPTIONS" });
  const g0 = await call(potUrl);
  must(g0.status === 200, `pot GET ${g0.status}`);
  const problems = [...validateHeaders(g0.headers), ...validateHeaders(opt.headers), ...validateAction(g0.body)];
  must(problems.length === 0, `pot GET does not conform: ${problems.join("; ")}`);
  const raised0 = g0.body.description as string;
  step({ step: "2. pot Blink GET conforms to the Actions spec (headers, OPTIONS, card)", endpoint: potUrl, optionsStatus: opt.status, headers: hdr(g0.headers), title: g0.body.title, actions: g0.body.links.actions.map((a: Json) => a.label), description: raised0, icon: g0.body.icon, iconStatus: (await fetch(g0.body.icon)).status });
  const act = (await call(`${SITE}/actions.json`));
  step({ step: "2b. actions.json", endpoint: `${SITE}/actions.json`, status: act.status, rules: act.body.rules, headers: hdr(act.headers) });

  // 3. guest 1 through the Blink POST
  const bad = await post(`${potUrl}?amount=500`, { account: guest1.publicKey.toBase58() });
  must(bad.status === 400 && typeof bad.body.message === "string", "an out-of-range amount should be refused with {message}");
  const p1 = await post(`${potUrl}?amount=5&name=Rhea&note=${encodeURIComponent("Congratulations from the Blink")}`, { account: guest1.publicKey.toBase58() });
  must(p1.status === 200, `pot POST ${p1.status} ${p1.text.slice(0, 200)}`);
  const pp = validatePost(p1.body);
  must(pp.length === 0, `pot POST does not conform: ${pp.join("; ")}`);
  const s1 = await signAndSend("chip-in 1", p1.body.transaction, guest1);
  const th = await post(p1.body.links.next.href, { account: guest1.publicKey.toBase58(), signature: s1.sig });
  must(th.status === 200, `thanks ${th.status} ${th.text.slice(0, 200)}`);
  const tp = validateAction(th.body);
  must(tp.length === 0, `thanks card does not conform: ${tp.join("; ")}`);
  step({ step: "3. guest 1 chips in $5 through the pot Blink (POST, sign, send, confirm, chained thank-you card)", endpoint: `${potUrl}?amount=5&name=Rhea`, headers: hdr(p1.headers), message: p1.body.message, signature: s1.sig, explorer: ex(s1.sig), feePayer: s1.feePayer, chained: { href: p1.body.links.next.href, status: th.status, title: th.body.title, description: th.body.description, actions: th.body.links.actions.map((a: Json) => a.label) }, outOfRange: { status: bad.status, message: bad.body.message } });

  // 4. guest 2 through the Solana Pay path
  const pay = await call(`${SITE}/api/actions/pot/${slug}/pay?amount=3`);
  must(pay.status === 200 && pay.body.solanaPay.startsWith("solana:"), "pay data");
  const link = decodeURIComponent(pay.body.solanaPay.slice("solana:".length));
  const spGet = await call(link);
  must(typeof spGet.body.label === "string" && typeof spGet.body.icon === "string", "Solana Pay GET needs label and icon");
  const spPost = await post(link, { account: guest2.publicKey.toBase58() });
  must(spPost.status === 200, `solana pay POST ${spPost.status} ${spPost.text.slice(0, 200)}`);
  const s2 = await signAndSend("chip-in 2", spPost.body.transaction, guest2);
  step({ step: "4. guest 2 chips in $3 by decoding the Solana Pay transaction-request URL (GET label+icon, POST account)", solanaPay: pay.body.solanaPay, qrSvgBytes: String(pay.body.qrSvg).length, getLabel: spGet.body.label, message: spPost.body.message, signature: s2.sig, explorer: ex(s2.sig) });

  await sleep(2500);
  const after = await call(potUrl);
  const potApi = await call(`${SITE}/api/pot/${slug}?t=${Date.now()}`);
  step({ step: "4b. the pot after both chip-ins", cardDescription: after.body.description, onChainChips: potApi.body.onChainChips, contributors: potApi.body.contributors, totalUsd: potApi.body.totalUsd, wall: (potApi.body.wall ?? []).map((w: Json) => ({ name: w.name, usd: w.usd, proof: w.proof })) });

  // 5. gift Blink
  const giftUrl = `${SITE}/api/actions/gift/${giftC.gift}`;
  const gg = await call(giftUrl);
  must(gg.status === 200, `gift GET ${gg.status} ${gg.text.slice(0, 200)}`);
  const gp = [...validateHeaders(gg.headers), ...validateAction(gg.body)];
  must(gp.length === 0, `gift GET does not conform: ${gp.join("; ")}`);
  must(!gg.text.includes(claimGift.publicKey.toBase58()), "the gift card must not contain the claim key");
  const stranger = await post(`${giftUrl}?do=topup&amount=5`, { account: guest1.publicKey.toBase58() });
  must(stranger.status === 403, `a stranger's top-up should be refused, got ${stranger.status}`);
  const tu = await post(`${giftUrl}?do=topup&amount=5`, { account: organiser.publicKey.toBase58() });
  must(tu.status === 200, `topup ${tu.status} ${tu.text.slice(0, 200)}`);
  const tus = await signAndSend("top-up", tu.body.transaction, organiser);
  const cn = await post(`${giftUrl}?do=cancel`, { account: organiser.publicKey.toBase58() });
  must(cn.status === 200, `cancel ${cn.status} ${cn.text.slice(0, 200)}`);
  const cns = await signAndSend("cancel", cn.body.transaction, organiser);
  const gAfter = await call(giftUrl);
  step({ step: "5. gift Blink: sealed card, stranger refused, sender top-up and cancel", endpoint: giftUrl, headers: hdr(gg.headers), title: gg.body.title, description: gg.body.description, actions: gg.body.links.actions.map((a: Json) => a.label), claimKeyInCard: false, strangerTopUp: { status: stranger.status, message: stranger.body.message }, topUp: { message: tu.body.message, signature: tus.sig, explorer: ex(tus.sig) }, cancel: { message: cn.body.message, signature: cns.sig, explorer: ex(cns.sig) }, cardAfterCancel: { disabled: gAfter.body.disabled, error: gAfter.body.error } });

  proof.ok = true;
  writeFileSync(path.resolve(__dirname, "../docs/actions-e2e-proof.json"), JSON.stringify(proof, null, 2) + "\n");
  console.log("wrote docs/actions-e2e-proof.json");
}
main().catch((e) => { console.error(e.message); process.exit(1); });
