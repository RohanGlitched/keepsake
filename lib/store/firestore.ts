import "server-only";
import type { Store, GiftMeta, PotMeta, Chip } from "./index";
import type { Receipt } from "../choose";
import { COL, fsCount, fsCreate, fsGet, fsQuery, fsSet, fsText, fsUpdateFields } from "./fs";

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
    // An update keeps the stored `live` flag (a finished gift stays finished); only a brand-new record starts live.
    const base = { d: JSON.stringify(g), sender: g.sender, ts: g.createdTs };
    if (await fsUpdateFields(COL.gifts, g.address, base)) return;
    if (await fsCreate(COL.gifts, g.address, { ...base, live: "1" })) return;
    await fsUpdateFields(COL.gifts, g.address, base);
  },
  async listLiveGifts(limit = 500, after) {
    const rows = await fsQuery(COL.gifts, { where: ["live", "1"], limit, byName: true, after });
    return rows.map((d) => JSON.parse(fsText(d, "d") || "null") as GiftMeta | null).filter((g): g is GiftMeta => Boolean(g));
  },
  countLive: () => fsCount(COL.gifts, ["live", "1"]),
  async markGiftDone(address) {
    await fsUpdateFields(COL.gifts, address, { live: "0" });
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
  putPot: (p) => fsCreate(COL.pots, p.slug, { d: JSON.stringify(p), ts: p.createdTs }),
  async addChip(slug, c: Chip) {
    // Read-modify-write guarded by the document's update time, so two chip-ins at once both land.
    for (let i = 0; i < 6; i++) {
      const d = await fsGet(COL.pots, slug);
      const t = fsText(d ?? undefined, "d");
      if (!d || !t) return null;
      const p = JSON.parse(t) as PotMeta;
      if (p.chips.some((x) => x.sig === c.sig)) return p;
      // A real, signed record replaces the chain-recovered placeholder ("A guest") for the same wallet.
      if (!c.sig.startsWith("chain:")) p.chips = p.chips.filter((x) => x.sig !== `chain:${c.contributor}`);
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
