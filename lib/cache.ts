import "server-only";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { COL, firestoreOn, fsGet, fsSet, fsText, fsInt } from "./store/fs";

// Small two-level cache: memory first, then disk (so dev restarts don't spend API credits again).
// On Vercel the disk layer lives in /tmp and is per instance; that's fine, it's only a cache.

// Recorded-fixture demo runs (DEMO_FIXTURES=1) keep their own folder, so a later run with a real key never serves recorded data as live.
const MODE_DIR = process.env.DEMO_FIXTURES === "1" ? "demo" : "";
export const DATA_DIR = process.env.VERCEL ? path.join(os.tmpdir(), "keepsake-data") : path.join(process.cwd(), ".data", MODE_DIR);

type Entry<T> = { key: string; fetchedAt: number; data: T };
const mem = new Map<string, Entry<unknown>>();

function file(ns: string, key: string) {
  const h = crypto.createHash("sha1").update(key).digest("hex");
  return path.join(DATA_DIR, ns, `${h}.json`);
}

// Third layer: Firestore (keepsake_cache), shared by every serverless instance. Without it each cold
// instance would refetch everything from Coingecko (and take ~10 s doing it, behind the request gate).
const MAX_REMOTE = 900_000;
const rid = (ns: string, key: string) => `${ns}_${crypto.createHash("sha1").update(key).digest("hex")}`;

async function remoteGet<T>(ns: string, key: string): Promise<Entry<T> | null> {
  if (!firestoreOn()) return null;
  try {
    const d = await fsGet(COL.cache, rid(ns, key));
    const t = fsText(d ?? undefined, "d");
    if (!d || !t) return null;
    return { key, fetchedAt: fsInt(d, "at"), data: JSON.parse(t) as T };
  } catch {
    return null;
  }
}

/** Memory, then disk, then (when `maxAgeMs` says what we hold is too old, or we hold nothing) Firestore. */
export async function cacheGet<T>(ns: string, key: string, maxAgeMs?: number): Promise<Entry<T> | null> {
  const k = `${ns}:${key}`;
  let local = (mem.get(k) as Entry<T> | undefined) ?? null;
  if (!local) {
    try {
      local = JSON.parse(fs.readFileSync(file(ns, key), "utf8")) as Entry<T>;
      mem.set(k, local);
    } catch {
      local = null;
    }
  }
  if (local && (maxAgeMs == null || Date.now() - local.fetchedAt < maxAgeMs)) return local;
  const remote = await remoteGet<T>(ns, key);
  if (remote && (!local || remote.fetchedAt > local.fetchedAt)) {
    mem.set(k, remote as Entry<unknown>);
    return remote;
  }
  return local;
}

export async function cacheSet<T>(ns: string, key: string, data: T): Promise<Entry<T>> {
  const e: Entry<T> = { key, fetchedAt: Date.now(), data };
  mem.set(`${ns}:${key}`, e);
  try {
    const f = file(ns, key);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(e));
  } catch {
    /* read-only FS: memory only */
  }
  if (firestoreOn()) {
    const t = JSON.stringify(data);
    if (t.length < MAX_REMOTE) await fsSet(COL.cache, rid(ns, key), { d: t, at: e.fetchedAt, ns, k: key.slice(0, 200) }).catch(() => {});
  }
  return e;
}

export function readJson<T>(name: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), "utf8")) as T;
  } catch {
    return fallback;
  }
}
export function writeJson(name: string, value: unknown) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const f = path.join(DATA_DIR, name);
    fs.writeFileSync(f + ".tmp", JSON.stringify(value, null, 1));
    fs.renameSync(f + ".tmp", f);
  } catch {
    /* ignore */
  }
}
