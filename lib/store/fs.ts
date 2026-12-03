import "server-only";
import { googleToken } from "./gauth";

// Firestore over REST, so there is no SDK to bundle and no key to hold. Shared database: every
// collection Keepsake touches starts with `keepsake_`.
const PROJECT = process.env.GCP_PROJECT_ID || "project-5523359e-5941-4df4-998";
const DB = process.env.FIRESTORE_DATABASE || "(default)";
const ROOT = `projects/${PROJECT}/databases/${DB}/documents`;
const BASE = `https://firestore.googleapis.com/v1/${ROOT}`;

export const COL = {
  gifts: "keepsake_gifts",
  pots: "keepsake_pots",
  receipts: "keepsake_receipts",
  cache: "keepsake_cache",
  kv: "keepsake_kv",
  meta: "keepsake_meta",
};

/** True when records should live in Firestore (always on Vercel, opt-in elsewhere). */
export const firestoreOn = () => (process.env.STORE_DRIVER ? process.env.STORE_DRIVER === "firestore" : Boolean(process.env.VERCEL));

type Val = { stringValue?: string; integerValue?: string; doubleValue?: number; booleanValue?: boolean; timestampValue?: string; mapValue?: { fields?: Record<string, Val> } };
export type Doc = { name: string; fields?: Record<string, Val>; updateTime?: string };

async function call(method: string, url: string, body?: unknown, retries = 2): Promise<Response> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, {
        method,
        headers: { authorization: `Bearer ${await googleToken()}`, "content-type": "application/json", "x-goog-user-project": PROJECT },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });
      if (r.status >= 500 && i < retries) { await new Promise((x) => setTimeout(x, 300 * (i + 1))); continue; }
      return r;
    } catch (e) {
      if (i >= retries) throw e;
      await new Promise((x) => setTimeout(x, 300 * (i + 1)));
    }
  }
}

const enc = (o: Record<string, string | number>): Record<string, Val> =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "number" ? { integerValue: String(Math.trunc(v)) } : { stringValue: v }]));
const str = (d: Doc | undefined, k: string) => d?.fields?.[k]?.stringValue;
const int = (d: Doc | undefined, k: string) => Number(d?.fields?.[k]?.integerValue ?? 0);

export const docId = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 200) || "_";

export async function fsGet(col: string, id: string): Promise<Doc | null> {
  const r = await call("GET", `${BASE}/${col}/${docId(id)}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Firestore get ${col}: HTTP ${r.status}`);
  return (await r.json()) as Doc;
}

/** Whole-document write. With `ifUpdateTime` it only succeeds when nobody wrote in between. */
export async function fsSet(col: string, id: string, fields: Record<string, string | number>, ifUpdateTime?: string): Promise<boolean> {
  const q = ifUpdateTime ? `?currentDocument.updateTime=${encodeURIComponent(ifUpdateTime)}` : "";
  const r = await call("PATCH", `${BASE}/${col}/${docId(id)}${q}`, { fields: enc(fields) });
  if (r.status === 409 || r.status === 400 || r.status === 412) {
    if (ifUpdateTime) return false;
  }
  if (!r.ok) throw new Error(`Firestore set ${col}: HTTP ${r.status}`);
  return true;
}

export async function fsQuery(col: string, opts: { where?: [string, string]; orderBy?: string; limit?: number }): Promise<Doc[]> {
  const sq: Record<string, unknown> = { from: [{ collectionId: col }], limit: opts.limit ?? 50 };
  if (opts.where) sq.where = { fieldFilter: { field: { fieldPath: opts.where[0] }, op: "EQUAL", value: { stringValue: opts.where[1] } } };
  if (opts.orderBy) sq.orderBy = [{ field: { fieldPath: opts.orderBy }, direction: "DESCENDING" }];
  const r = await call("POST", `${BASE}:runQuery`, { structuredQuery: sq });
  if (!r.ok) throw new Error(`Firestore query ${col}: HTTP ${r.status}`);
  const rows = (await r.json()) as { document?: Doc }[];
  return rows.map((x) => x.document).filter((d): d is Doc => Boolean(d));
}

/** Atomic counters: increments `paths` by one and stamps `last.<name>` with the server time. */
export async function fsBump(col: string, id: string, paths: string[], stamp: string[] = []): Promise<void> {
  const r = await call("POST", `${BASE}:commit`, {
    writes: [{
      transform: {
        document: `${ROOT}/${col}/${docId(id)}`,
        fieldTransforms: [
          ...paths.map((p) => ({ fieldPath: p, increment: { integerValue: "1" } })),
          ...stamp.map((p) => ({ fieldPath: p, setToServerValue: "REQUEST_TIME" })),
        ],
      },
    }],
  });
  if (!r.ok) throw new Error(`Firestore bump ${col}: HTTP ${r.status}`);
}

export async function fsGetMap(col: string, id: string): Promise<Record<string, unknown> | null> {
  const d = await fsGet(col, id);
  if (!d?.fields) return null;
  const un = (v: Val): unknown => (v.mapValue ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, un(x)])) : v.timestampValue ? Date.parse(v.timestampValue) : v.integerValue != null ? Number(v.integerValue) : v.stringValue ?? v.doubleValue ?? v.booleanValue);
  return Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, un(v)]));
}

export const fsText = str;
export const fsInt = int;
