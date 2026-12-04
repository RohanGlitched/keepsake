import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { Keypair, SystemProgram, Transaction, PublicKey } from "@solana/web3.js";

// Route-level regression tests for the forgeries the R3 and R4 reviewers proved on the live site.
// The chain and the relayer are faked; the stores, the request checks and the budget are the real code.
const relayed: string[] = [];
const chainGift = new Map<string, { sender: string; status: string }>();
let unopened: number | null = 0;
const relayerKp = Keypair.generate();
const sweep: string[] = [];

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "9.9.9.9" }) }));
vi.mock("@/lib/solana/relayer", async () => {
  const actual = await vi.importActual<typeof import("@/lib/solana/relayer")>("@/lib/solana/relayer");
  return {
    ...actual,
    relayerConfigured: () => true,
    floorOk: async () => true,
    paced: async () => true,
    unopenedBySender: async () => unopened,
    relayer: () => relayerKp,
    relayClientSigned: async (b64: string) => { relayed.push(b64); return "FAKESIG" + relayed.length; },
    readGift: async (a: string) => {
      const g = chainGift.get(a);
      return { account: g ? ({ sender: g.sender, status: g.status, mint: "M", contributors: 0, potClosed: false } as never) : null, lamports: 0 };
    },
    buildCreate: async () => { throw new Error("stop here"); },
  };
});
const builds = new Map<string, unknown>();
vi.mock("@/lib/builds", async () => {
  const actual = await vi.importActual<typeof import("@/lib/builds")>("@/lib/builds");
  return { ...actual, recallBuild: async (g: string) => builds.get(g) ?? null, rememberBuild: async (g: string, b: unknown) => { builds.set(g, b); } };
});

import { messageHash } from "@/lib/builds";
import { store, type GiftMeta } from "@/lib/store";
import { localStore } from "@/lib/store/local";
import { ixCancel, ixClosePot, giftPda, ixDeposit } from "@/lib/solana/program";
import { DAILY_RENT_BUDGET, rentBudgetLeft, spendRent } from "@/lib/solana/relayer";
import { POST as submit } from "@/app/api/send/submit/route";
import { POST as build } from "@/app/api/send/build/route";
import { POST as giftPost } from "@/app/api/gift/[address]/route";

const post = (url: string, body: unknown) => new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const b64 = (tx: Transaction) => tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
const blockhash = "11111111111111111111111111111111";
const dataRoot = path.join(process.cwd(), ".data", "store");
const made: string[] = [];

function plainTx(...ixs: Transaction["instructions"]) {
  const tx = new Transaction();
  tx.feePayer = relayerKp.publicKey;
  tx.recentBlockhash = blockhash;
  tx.add(...ixs);
  return tx;
}
const rnd = () => Keypair.generate().publicKey.toBase58();

afterAll(() => {
  for (const f of made) fs.rmSync(f, { force: true });
});
beforeEach(() => { relayed.length = 0; chainGift.clear(); unopened = 0; builds.clear(); });

function seedGiftMeta(address: string, sender: string): GiftMeta {
  const m = { address, sender, cluster: "devnet", kind: "single", basket: "sp500", createSig: "CREATESIG", createdTs: 1 } as unknown as GiftMeta;
  made.push(path.join(dataRoot, "gifts", `${address}.json`));
  return m;
}

describe("send/submit refuses forged transactions", () => {
  it("an unrelated transaction is not relayed", async () => {
    const gift = rnd();
    const real = plainTx(SystemProgram.transfer({ fromPubkey: relayerKp.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 1 }));
    const other = plainTx(SystemProgram.transfer({ fromPubkey: relayerKp.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 2 }));
    builds.set(gift, { msgHash: messageHash(b64(real)), sender: rnd(), kind: "single", basket: "sp500" });
    const r = await submit(post("http://x/api/send/submit", { gift, tx: b64(other) }));
    expect(r.status).toBe(400);
    expect(relayed).toHaveLength(0);
  });
  it("a gift with no build on record is not relayed", async () => {
    const r = await submit(post("http://x/api/send/submit", { gift: rnd(), tx: b64(plainTx(SystemProgram.transfer({ fromPubkey: relayerKp.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 3 }))) }));
    expect(r.status).toBe(400);
    expect(relayed).toHaveLength(0);
  });
});

describe("a pot's link can't be taken over", () => {
  const names = `Takeover ${Math.random().toString(36).slice(2, 8)}`;
  const slugOf = (gift: string) => `${names.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${gift.slice(0, 16).toLowerCase()}`;
  const pot = (slug: string, gift: string, organiser: string) => ({ slug, gift, names, occasion: "wedding", dateIso: "", basket: "sp500", goalUsd: null, listed: false, organiser, createdTs: 1, chips: [] });

  it("putPot is create-only in the local store", async () => {
    const slug = `t-${Math.random().toString(36).slice(2, 10)}`;
    made.push(path.join(dataRoot, "pots", `${slug}.json`));
    expect(await localStore.putPot(pot(slug, "GIFT_A", "ORG_A"))).toBe(true);
    expect(await localStore.putPot(pot(slug, "GIFT_B", "ORG_B"))).toBe(false);
    expect((await localStore.getPot(slug))?.gift).toBe("GIFT_A");
  });

  it("the slug carries 16 characters of the gift address, not 4", async () => {
    const gift = rnd(), attackerGift = rnd();
    const victim = rnd(), attacker = rnd();
    const tx = plainTx(SystemProgram.transfer({ fromPubkey: relayerKp.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 5 }));
    chainGift.set(gift, { sender: victim, status: "open" });
    builds.set(gift, { msgHash: messageHash(b64(tx)), sender: victim, kind: "pot", basket: "sp500", usd: 0, country: "IN", receiptHash: "00", mirrors: "x", symbol: "S", requested: "sp500" });
    const r = await submit(post("http://x/api/send/submit", { gift, tx: b64(tx), pot: { names, occasion: "wedding", dateIso: "", goalUsd: null, listed: false } }));
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.potSlug).toBe(slugOf(gift));
    made.push(path.join(dataRoot, "pots", `${j.potSlug}.json`), path.join(dataRoot, "gifts", `${gift}.json`));
    // A second pot that tries to claim the victim's exact slug (the old 4-character scheme made this easy to grind) is refused and nothing is relayed.
    const before = relayed.length;
    const tx2 = plainTx(SystemProgram.transfer({ fromPubkey: relayerKp.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 6 }));
    chainGift.set(attackerGift, { sender: attacker, status: "open" });
    // Force the collision: store a pot for the attacker's slug that belongs to someone else, then submit.
    await localStore.putPot(pot(slugOf(attackerGift), "SOMEONE_ELSES_GIFT", victim));
    made.push(path.join(dataRoot, "pots", `${slugOf(attackerGift)}.json`));
    builds.set(attackerGift, { msgHash: messageHash(b64(tx2)), sender: attacker, kind: "pot", basket: "sp500", usd: 0, country: "IN", receiptHash: "00", mirrors: "x", symbol: "S", requested: "sp500" });
    const r2 = await submit(post("http://x/api/send/submit", { gift: attackerGift, tx: b64(tx2), pot: { names, occasion: "wedding", dateIso: "", goalUsd: null, listed: false } }));
    expect(r2.status).toBe(409);
    expect(relayed.length).toBe(before);
    expect((await store.getPot(slugOf(attackerGift)))?.gift).toBe("SOMEONE_ELSES_GIFT");
    // And the victim's pot is untouched.
    expect((await store.getPot(slugOf(gift)))?.organiser).toBe(victim);
  });
});

describe("relay-cancel only relays the sender's own cancel of that gift", () => {
  const sender = Keypair.generate();
  const claim = Keypair.generate().publicKey;
  const [giftKey] = giftPda(claim);
  const gift = giftKey.toBase58();
  const mint = Keypair.generate().publicKey;
  const tokenProgram = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
  const cancelIx = (g = giftKey, s = sender.publicKey) => ixCancel({ sender: s, gift: g, mint, tokenProgram, rentPayer: relayerKp.publicKey });
  const signed = (tx: Transaction, who: Keypair) => { tx.partialSign(who); return tx; };
  const call = (tx: Transaction, action = "relay-cancel", address = gift) => giftPost(post(`http://x/api/gift/${address}`, { action, tx: b64(tx) }), { params: Promise.resolve({ address }) });

  beforeEach(async () => {
    chainGift.set(gift, { sender: sender.publicKey.toBase58(), status: "open" });
    await localStore.putGift(seedGiftMeta(gift, sender.publicKey.toBase58()));
  });

  it("refuses an unrelated relayer-signed transaction (the R4 forgery) and records nothing", async () => {
    const stranger = Keypair.generate();
    const chipLike = plainTx(ixDeposit({ contributor: stranger.publicKey, gift: giftKey, mint, tokenProgram, source: stranger.publicKey, isPot: true, payer: relayerKp.publicKey, exact: 1n }));
    const r = await call(signed(chipLike, stranger));
    expect(r.status).toBe(400);
    expect(relayed).toHaveLength(0);
    expect((await store.getGift(gift))?.cancelSig).toBeUndefined();
  });
  it("refuses a cancel for a different gift, or one the sender did not sign", async () => {
    const otherGift = giftPda(Keypair.generate().publicKey)[0];
    expect((await call(signed(plainTx(cancelIx(otherGift)), sender))).status).toBe(400);
    const stranger = Keypair.generate();
    expect((await call(signed(plainTx(cancelIx(giftKey, stranger.publicKey)), stranger))).status).toBe(400);
    expect((await call(plainTx(cancelIx()))).status).toBe(400); // no signature at all
    expect(relayed).toHaveLength(0);
    expect((await store.getGift(gift))?.cancelSig).toBeUndefined();
  });
  it("refuses a close_pot sent as a cancel, and a cancel with extra instructions", async () => {
    expect((await call(signed(plainTx(ixClosePot({ sender: sender.publicKey, gift: giftKey })), sender))).status).toBe(400);
    const extra = plainTx(cancelIx(), SystemProgram.transfer({ fromPubkey: relayerKp.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 1 }));
    expect((await call(signed(extra, sender))).status).toBe(400);
    expect(relayed).toHaveLength(0);
  });
  it("relays and records the sender's real cancel", async () => {
    const r = await call(signed(plainTx(cancelIx()), sender));
    expect(r.status).toBe(200);
    expect(relayed).toHaveLength(1);
    expect((await store.getGift(gift))?.cancelSig).toMatch(/^FAKESIG/);
  });
});

describe("sponsored rent is capped", () => {
  const sender = Keypair.generate().publicKey.toBase58();
  const claim = Keypair.generate().publicKey.toBase58();
  const body = { basket: "sp500", usd: 10, country: "IN", sender, claim };

  it("the shared daily budget runs out", async () => {
    // Asking (a build) spends nothing; only landed creations do.
    for (let i = 0; i < 50; i++) await rentBudgetLeft();
    expect(await rentBudgetLeft()).toBe(true);
    for (let i = 0; i < DAILY_RENT_BUDGET; i++) await spendRent();
    expect(await rentBudgetLeft()).toBe(false);
  });
  it("send/build refuses a seal longer than a year", async () => {
    const r = await build(post("http://x/api/send/build", { ...body, unlockTs: Math.floor(Date.now() / 1000) + 2 * 366 * 86400 }));
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/one year/);
  });
});
