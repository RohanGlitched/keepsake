import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../cache";
import type { Store, GiftMeta, PotMeta, Chip } from "./index";
import type { Receipt } from "../choose";

// Local backend: one JSON file per record under .data/store. Good for dev and a single VM.
const root = path.join(DATA_DIR, "store");
const safe = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, "");
const f = (col: string, id: string) => path.join(root, col, `${safe(id)}.json`);

function read<T>(col: string, id: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(f(col, id), "utf8")) as T;
  } catch {
    return null;
  }
}
function write(col: string, id: string, v: unknown) {
  const p = f(col, id);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p + ".tmp", JSON.stringify(v, null, 1));
  fs.renameSync(p + ".tmp", p);
}
function all<T>(col: string): T[] {
  try {
    return fs
      .readdirSync(path.join(root, col))
      .filter((n) => n.endsWith(".json"))
      .map((n) => JSON.parse(fs.readFileSync(path.join(root, col, n), "utf8")) as T);
  } catch {
    return [];
  }
}

export const localStore: Store = {
  async getGift(a) { return read<GiftMeta>("gifts", a); },
  async putGift(g) { write("gifts", g.address, g); },
  async listGifts(filter = {}) {
    return all<GiftMeta>("gifts")
      .filter((g) => !filter.sender || g.sender === filter.sender)
      .sort((a, b) => b.createdTs - a.createdTs)
      .slice(0, filter.limit ?? 50);
  },
  async listLiveGifts(limit = 500, after) {
    return all<GiftMeta>("gifts").sort((a, b) => (a.address < b.address ? -1 : 1)).filter((g) => !after || g.address > after).slice(0, limit);
  },
  async countLive() { return all<GiftMeta>("gifts").length; },
  async markGiftDone() { /* the local store keeps no status; the keeper just re-checks */ },
  async getPot(s) { return read<PotMeta>("pots", s); },
  async putPot(p) {
    // Create-only: "wx" fails when the file exists, so a pot is never replaced.
    const file = f("pots", p.slug);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try { fs.writeFileSync(file, JSON.stringify(p, null, 1), { flag: "wx" }); return true; } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw e;
    }
  },
  async addChip(slug, c: Chip) {
    const p = read<PotMeta>("pots", slug);
    if (!p) return null;
    if (!p.chips.some((x) => x.sig === c.sig)) {
      if (!c.sig.startsWith("chain:")) p.chips = p.chips.filter((x) => x.sig !== `chain:${c.contributor}`);
      p.chips.push(c);
    }
    write("pots", slug, p);
    return p;
  },
  async listPots(limit = 20) {
    return all<PotMeta>("pots").sort((a, b) => b.createdTs - a.createdTs).slice(0, limit);
  },
  async getReceipt(h) { return read<Receipt>("receipts", h); },
  async putReceipt(h, r) { write("receipts", h, r); },
};
