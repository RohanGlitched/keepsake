// The gift's one-time key. It is born in the sender's browser, travels only in the link's
// #fragment (browsers never send fragments to servers), and signs exactly one message.
import { Keypair } from "@solana/web3.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { scryptAsync } from "@noble/hashes/scrypt.js";
import bs58 from "bs58";

const te = new TextEncoder();

/** The passphrase is a second lock for printed cards. The claim public key is on chain, so a stolen QR can be
 * tested against guesses offline: the lock is only as strong as the passphrase. Ten characters minimum, no common passwords,
 * and the sender is offered a generated one (about 59 bits) instead. Scrypt N = 2^16 slows each guess. */
export const PASSPHRASE_MIN = 10;
// The commonest passwords. A typed passphrase is tested offline against the public claim key, so these fall in seconds.
const COMMON = new Set(("password passw0rd password1 password12 password123 passwort 12345678 123456789 1234567890 qwertyuiop qwerty123 qwertyui " +
  "iloveyou iloveyou1 iloveyou2 letmein123 welcome1 welcome123 admin123 administrator abc12345 abcd1234 abcdefgh abcdefghij 11111111 00000000 " +
  "1q2w3e4r 1qaz2wsx monkey123 dragon123 football1 baseball1 superman1 trustno1 sunshine1 princess1 master123 shadow123 michael1 jennifer1 " +
  "happybirthday happybirthday1 birthday123 congratulations happy2024 happy2025 happy2026 solana123 keepsake1 keepsake123 changeme1 secret123 " +
  "mypassword mypassword1 testtest1 test1234 asdfghjkl zxcvbnm123 loveyou123 forever123 family123 wedding123 weddingday").split(" "));
export function passphraseProblem(p: string): string | null {
  const t = p.normalize("NFKC").trim();
  const low = t.toLowerCase().replace(/[\s\-_.]+/g, "");
  if (t.length < PASSPHRASE_MIN) return `Use at least ${PASSPHRASE_MIN} characters, or let us suggest one.`;
  if (new Set(low).size < 5) return "That's too easy to guess. Use a longer, more varied phrase.";
  if (COMMON.has(low) || COMMON.has(low.replace(/[0-9]+$/, ""))) return "That's one of the most common passwords, so it could be guessed in seconds. Use a longer phrase or let us suggest one.";
  if (/^(?:0123456789|1234567890|abcdefghij|qwertyuiop|asdfghjkl)/.test(low) || /^(.{1,3})+$/.test(low)) return "That's a keyboard or repeating pattern. Use a longer, more varied phrase.";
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
