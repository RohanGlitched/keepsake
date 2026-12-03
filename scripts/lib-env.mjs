// Shared helpers for the devnet scripts. Devnet only: every script checks the genesis hash before it signs.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import bs58 from "bs58";
import { Connection, Keypair } from "@solana/web3.js";

export const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
export const ENV_FILE = path.join(process.cwd(), ".env.local");
export const KEY_DIR = path.join(os.homedir(), ".long-tail", "keepsake"); // outside the repo, never committed

export function readEnv() {
  const out = {};
  try {
    for (const l of fs.readFileSync(ENV_FILE, "utf8").split(/\r?\n/)) {
      const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) out[m[1]] = m[2];
    }
  } catch { /* no .env.local yet */ }
  return { ...out, ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k in out || k.startsWith("SOLANA_") || k.startsWith("RELAYER") || k.startsWith("PRACTICE"))) };
}

/** Sets or replaces KEY=value lines in .env.local (creating it from .env.example when missing). */
export function writeEnv(pairs) {
  let text = "";
  try { text = fs.readFileSync(ENV_FILE, "utf8"); } catch { try { text = fs.readFileSync(path.join(process.cwd(), ".env.example"), "utf8"); } catch { text = ""; } }
  for (const [k, v] of Object.entries(pairs)) {
    const re = new RegExp(`^${k}=.*$`, "m");
    text = re.test(text) ? text.replace(re, `${k}=${v}`) : text.replace(/\s*$/, "\n") + `${k}=${v}\n`;
  }
  fs.writeFileSync(ENV_FILE, text);
}

export async function devnet() {
  const rpc = readEnv().SOLANA_RPC_DEVNET || "https://api.devnet.solana.com";
  const conn = new Connection(rpc, "confirmed");
  const gen = await conn.getGenesisHash();
  if (gen !== DEVNET_GENESIS) throw new Error(`${rpc} is not devnet (genesis ${gen}). Refusing to sign.`);
  return conn;
}

/** A keypair kept in ~/.long-tail/keepsake/<name>.json (created when missing). Returns the Keypair. */
export function keypair(name) {
  fs.mkdirSync(KEY_DIR, { recursive: true });
  const file = path.join(KEY_DIR, `${name}.json`);
  if (fs.existsSync(file)) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8"))));
  const kp = Keypair.generate();
  fs.writeFileSync(file, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  return kp;
}

export const b58 = (kp) => bs58.encode(kp.secretKey);
export const fromB58 = (s) => Keypair.fromSecretKey(bs58.decode(s));
