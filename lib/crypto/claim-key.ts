// The gift's one-time key. It is born in the sender's browser, travels only in the link's
// #fragment (browsers never send fragments to servers), and signs exactly one message.
import { Keypair } from "@solana/web3.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { scryptAsync } from "@noble/hashes/scrypt.js";
import bs58 from "bs58";

const te = new TextEncoder();

/** The passphrase is a second lock for printed cards. The claim public key is on chain, so a stolen QR can be
 * tested against guesses offline: the lock is only as strong as the passphrase. Eight characters minimum,
 * and the sender is offered a generated one (about 59 bits) instead. Scrypt N = 2^16 slows each guess. */
export const PASSPHRASE_MIN = 8;
export function passphraseProblem(p: string): string | null {
  const t = p.normalize("NFKC").trim();
  if (t.length < PASSPHRASE_MIN) return `Use at least ${PASSPHRASE_MIN} characters, or let us suggest one.`;
  if (new Set(t.toLowerCase()).size < 4) return "That's too easy to guess. Use a longer, more varied phrase.";
  return null;
}
const SAFE = "abcdefghjkmnpqrstuvwxyz23456789"; // no look-alikes (i l o 0 1)
export function generatePassphrase(): string {
  const r = new Uint8Array(24);
  crypto.getRandomValues(r);
  const chars = Array.from(r, (b) => SAFE[b % SAFE.length]).slice(0, 12);
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8, 12)].map((g) => g.join("")).join("-");
}

export function newSeed(): Uint8Array {
  const s = new Uint8Array(32);
  crypto.getRandomValues(s);
  return s;
}

export const seedToFragment = (s: Uint8Array) => bs58.encode(s);
export function fragmentToSeed(f: string): Uint8Array | null {
  try {
    const s = bs58.decode(f.replace(/^#/, "").trim());
    return s.length === 32 ? s : null;
  } catch {
    return null;
  }
}

/** For printed cards: the QR carries s, the passphrase is handwritten. Both are needed.
 * Salt is bound to the seed (not the gift address, which itself depends on the derived key). */
export async function protectSeed(s: Uint8Array, passphrase: string): Promise<Uint8Array> {
  const salt = new Uint8Array([...te.encode("keepsake/v1"), ...sha256(s).slice(0, 16)]);
  const stretched = await scryptAsync(te.encode(passphrase.normalize("NFKC").trim().toLowerCase()), salt, { N: 2 ** 16, r: 8, p: 1, dkLen: 32 });
  return hkdf(sha256, new Uint8Array([...s, ...stretched]), undefined, te.encode("keepsake/claim/v1"), 32);
}

export const claimKeypair = (seed: Uint8Array) => Keypair.fromSeed(seed);

/** Key for the private note, derived from the same secret. */
export const messageKey = (seed: Uint8Array) => hkdf(sha256, seed, undefined, te.encode("keepsake/msg/v1"), 32);
