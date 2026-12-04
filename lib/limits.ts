import "server-only";
import { COL, firestoreOn, fsBump, fsGet, fsInt } from "./store/fs";

// Failure counter per key, shared across instances (Firestore) so a guesser can't dodge it by landing
// on a different serverless instance; in memory when Firestore is off. Window: 10 minutes, limit 10.
const WINDOW = 10 * 60_000;
const LIMIT = 10;
const mem = new Map<string, number[]>();
const slot = () => Math.floor(Date.now() / WINDOW);

export async function noteFailure(key: string) {
  if (firestoreOn()) { await fsBump(COL.meta, `fail-${key.replace(/[^A-Za-z0-9]/g, "_")}-${slot()}`, ["n"]).catch(() => {}); return; }
  const now = Date.now();
  mem.set(key, [...(mem.get(key) ?? []).filter((t) => now - t < WINDOW), now]);
}
export async function failedTooOften(key: string) {
  if (firestoreOn()) {
    try { return fsInt((await fsGet(COL.meta, `fail-${key.replace(/[^A-Za-z0-9]/g, "_")}-${slot()}`)) ?? undefined, "n") >= LIMIT; } catch { return false; }
  }
  return (mem.get(key) ?? []).filter((t) => Date.now() - t < WINDOW).length >= LIMIT;
}

// General shared rate limit: at most `max` hits per `windowMs` per key, counted in Firestore so every
// serverless instance sees the same number. Fixed windows. If Firestore is off or errors, it falls back to
// an in-memory count for this instance (fails open on the shared part, never blocks real users on an outage).
const hitsMem = new Map<string, number[]>();
export async function rateOk(key: string, max: number, windowMs: number): Promise<boolean> {
  const now = Date.now();
  const memOk = () => {
    const arr = (hitsMem.get(key) ?? []).filter((t) => now - t < windowMs);
    if (arr.length >= max) return false;
    arr.push(now);
    hitsMem.set(key, arr);
    return true;
  };
  if (!firestoreOn()) return memOk();
  try {
    const id = `rate-${key.replace(/[^A-Za-z0-9]/g, "_")}-${windowMs}-${Math.floor(now / windowMs)}`;
    await fsBump(COL.meta, id, ["n"]);
    const n = fsInt((await fsGet(COL.meta, id)) ?? undefined, "n");
    return n <= max;
  } catch {
    return memOk();
  }
}

/** How many hits the current window of a rate key has counted so far (for the health readout). */
export async function rateCount(key: string, windowMs: number): Promise<number | null> {
  const now = Date.now();
  if (!firestoreOn()) return (hitsMem.get(key) ?? []).filter((t) => now - t < windowMs).length;
  try {
    const id = `rate-${key.replace(/[^A-Za-z0-9]/g, "_")}-${windowMs}-${Math.floor(now / windowMs)}`;
    return fsInt((await fsGet(COL.meta, id)) ?? undefined, "n");
  } catch {
    return null;
  }
}
