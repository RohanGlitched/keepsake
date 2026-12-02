// AES-256-GCM in the browser. Only ciphertext reaches our storage, so we can't read the note.
import { messageKey } from "./claim-key";

export type Sealed = { iv: string; ct: string };
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function key(seed: Uint8Array) {
  const raw = messageKey(seed);
  return crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function sealNote(seed: Uint8Array, note: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(seed), new TextEncoder().encode(JSON.stringify(note)));
  return { iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}

export async function openNote<T>(seed: Uint8Array, s: Sealed): Promise<T | null> {
  try {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(s.iv) as BufferSource }, await key(seed), unb64(s.ct) as BufferSource);
    return JSON.parse(new TextDecoder().decode(pt)) as T;
  } catch {
    return null;
  }
}
