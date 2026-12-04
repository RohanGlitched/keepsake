import { recallBuild, messageHash } from "@/lib/builds";
import { readGift, relayClientSigned, explorer, spendRent } from "@/lib/solana/relayer";
import { store, type GiftMeta, type PotMeta } from "@/lib/store";
import { PRACTICE } from "@/lib/catalogue";
import { CLUSTER } from "@/lib/rpc";
import { body, fail, ok } from "@/lib/api";
import type { Sealed } from "@/lib/crypto/seal";

export const dynamic = "force-dynamic";

type In = {
  gift: string; tx: string; occasion?: string; design?: number; note?: Sealed | null; recipientCountry?: string; protected?: boolean;
  pot?: { names: string; occasion: string; dateIso: string; goalUsd: number | null; listed: boolean };
};

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "pot";

// Receives the sender-signed create tx, checks it, sends it, then indexes the gift.
export async function POST(req: Request) {
  const b = await body<In>(req);
  if (!b?.gift || !b.tx) return fail("Bad request");
  const build = await recallBuild(b.gift);
  if (!build) return fail("This gift took too long to wrap. Start again; nothing was sent.");
  // The record is only ever written for the transaction we built for this gift, and never over a gift that already has one.
  let same = false;
  try { same = messageHash(b.tx) === build.msgHash; } catch { /* malformed tx */ }
  if (!same) return fail("That isn't the transaction we prepared for this gift, so nothing was sent.", 400);
  const existing = await store.getGift(b.gift).catch(() => null);
  if (existing?.createSig) return fail("This gift already exists.", 409);
  // The pot's slug is its public identity (invitation, Blink, QR). It carries 16 characters of the gift's own address, so it
  // can't be ground to collide, and a slug that already belongs to a different gift is refused before anything is sent.
  const potSlug = build.kind === "pot" && b.pot ? `${slugify(String(b.pot.names ?? ""))}-${b.gift.slice(0, 16).toLowerCase()}` : undefined;
  if (potSlug) {
    const taken = await store.getPot(potSlug).catch(() => null);
    if (taken && taken.gift !== b.gift) return fail("That pot link is already taken.", 409);
  }
  let sig: string;
  try {
    sig = await relayClientSigned(b.tx);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "The network refused this transaction.", 400);
  }
  await spendRent(); // the budget is spent when a sponsored gift lands, not when it is built
  const chain = await readGift(b.gift);
  const acc = chain?.account;
  if (!acc || acc.sender !== build.sender) return fail("The gift wasn't found on chain after sending. Check the proof link.", 500);
  const p = PRACTICE[build.basket];
  const note = b.note && typeof b.note.iv === "string" && typeof b.note.ct === "string" && b.note.ct.length < 20_000 ? b.note : null;
  if (potSlug && b.pot) {
    const pot: PotMeta = {
      slug: potSlug, gift: b.gift, names: String(b.pot.names ?? "").slice(0, 80), occasion: (b.pot.occasion || "wedding").slice(0, 24), dateIso: (b.pot.dateIso || "").slice(0, 10),
      basket: build.basket, goalUsd: b.pot.goalUsd && b.pot.goalUsd > 0 ? Math.min(1000, b.pot.goalUsd) : null, listed: Boolean(b.pot.listed),
      organiser: build.sender, createdTs: Math.floor(Date.now() / 1000), chips: [],
    };
    // Create-only: never replaces a pot. If a pot for this very gift is already there (a retried submit) that is fine.
    if (!(await store.putPot(pot))) {
      const there = await store.getPot(potSlug);
      if (!there || there.gift !== b.gift || there.organiser !== build.sender) return fail("That pot link is already taken.", 409);
    }
  }
  const meta: GiftMeta = {
    address: b.gift, cluster: CLUSTER, kind: build.kind, basket: build.basket, symbol: build.symbol, mint: acc.mint, program: acc.tokenProgram,
    decimals: p.decimals, mirrors: build.mirrors, amountRaw: acc.totalIn, usdAtGift: build.usd, createdTs: acc.createdTs || Math.floor(Date.now() / 1000),
    unlockTs: acc.unlockTs, sender: acc.sender, recipientCountry: (b.recipientCountry || build.country).toUpperCase().slice(0, 2),
    occasion: (b.occasion || "just-because").slice(0, 24), design: Math.max(0, Math.min(2, Number(b.design) || 0)), protected: Boolean(b.protected),
    note, receiptHash: build.receiptHash, createSig: sig, potSlug,
  };
  await store.putGift(meta);
  return ok({ signature: sig, proof: explorer("tx", sig), vault: explorer("address", b.gift), potSlug });
}
