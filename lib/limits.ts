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
