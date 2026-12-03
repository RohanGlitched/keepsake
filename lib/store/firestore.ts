import "server-only";
import type { Store, GiftMeta, PotMeta, Chip } from "./index";
import type { Receipt } from "../choose";
import { COL, fsGet, fsQuery, fsSet, fsText } from "./fs";

// Firestore backend. One document per record: the record as JSON in `d`, plus the few fields we
// query or order by (`sender`, `ts`). Collections are all `keepsake_*` in the shared database.
async function read<T>(col: string, id: string): Promise<T | null> {
  const d = await fsGet(col, id);
  const t = fsText(d ?? undefined, "d");
  return t ? (JSON.parse(t) as T) : null;
}

export const firestoreStore: Store = {
  getGift: (a) => read<GiftMeta>(COL.gifts, a),
  async putGift(g) {
    await fsSet(COL.gifts, g.address, { d: JSON.stringify(g), sender: g.sender, ts: g.createdTs, live: "1" });
  },
  async listLiveGifts(limit = 500) {
    const rows = await fsQuery(COL.gifts, { where: ["live", "1"], limit });
    return rows.map((d) => JSON.parse(fsText(d, "d") || "null") as GiftMeta | null).filter((g): g is GiftMeta => Boolean(g));
  },
  async markGiftDone(address) {
    const g = await read<GiftMeta>(COL.gifts, address);
    if (g) await fsSet(COL.gifts, address, { d: JSON.stringify(g), sender: g.sender, ts: g.createdTs, live: "0" });
  },
  async listGifts(filter = {}) {
    const rows = await fsQuery(COL.gifts, filter.sender ? { where: ["sender", filter.sender], limit: 200 } : { orderBy: "ts", limit: filter.limit ?? 50 });
    return rows
      .map((d) => JSON.parse(fsText(d, "d") || "null") as GiftMeta | null)
      .filter((g): g is GiftMeta => Boolean(g))
      .sort((a, b) => b.createdTs - a.createdTs)
      .slice(0, filter.limit ?? 50);
  },
  getPot: (s) => read<PotMeta>(COL.pots, s),
  async putPot(p) {
    await fsSet(COL.pots, p.slug, { d: JSON.stringify(p), ts: p.createdTs });
  },
  async addChip(slug, c: Chip) {
    // Read-modify-write guarded by the document's update time, so two chip-ins at once both land.
    for (let i = 0; i < 6; i++) {
      const d = await fsGet(COL.pots, slug);
      const t = fsText(d ?? undefined, "d");
      if (!d || !t) return null;
      const p = JSON.parse(t) as PotMeta;
      if (p.chips.some((x) => x.sig === c.sig)) return p;
      p.chips.push(c);
      if (await fsSet(COL.pots, slug, { d: JSON.stringify(p), ts: p.createdTs }, d.updateTime)) return p;
      await new Promise((r) => setTimeout(r, 80 + Math.random() * 120));
    }
    throw new Error("Couldn't record the chip-in after several tries.");
  },
  async listPots(limit = 20) {
    const rows = await fsQuery(COL.pots, { orderBy: "ts", limit });
    return rows.map((d) => JSON.parse(fsText(d, "d") || "null") as PotMeta | null).filter((p): p is PotMeta => Boolean(p));
  },
  getReceipt: (h) => read<Receipt>(COL.receipts, h),
  async putReceipt(h, r) {
    await fsSet(COL.receipts, h, { d: JSON.stringify(r), ts: Date.now() });
  },
};
