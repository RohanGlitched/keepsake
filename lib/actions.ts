// Solana Actions / Blinks / Solana Pay helpers: headers, link builders, input cleaning and a spec validator.
// Pure (no server-only imports) so the UI can import the link builders and the tests can run the validator.
// Spec: Actions 2.4 (X-Action-Version), Solana Pay transaction request. DEVNET: every transaction these routes build is for devnet.

export const ACTION_VERSION = "2.4";
export const DEVNET_ID = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
export const MAINNET_ID = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
export const blockchainId = () => (process.env.SOLANA_CLUSTER === "mainnet-beta" ? MAINNET_ID : DEVNET_ID);

export const CHIP_MIN_USD = 1;
export const CHIP_MAX_USD = 100;
export const CHIP_PRESETS = [10, 25, 50] as const;

export function actionHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids",
    "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
    "X-Action-Version": ACTION_VERSION,
    "X-Blockchain-Ids": blockchainId(),
    "Cache-Control": "no-store",
    ...extra,
  };
}

/** Public origin for absolute links. The env value is ignored when it points at localhost (a dev leftover). */
export function siteOf(req: Request): string {
  const env = process.env.NEXT_PUBLIC_SITE_URL;
  if (env && !/localhost|127\.0\.0\.1/.test(env)) return env.replace(/\/$/, "");
  const u = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") || u.host;
  const proto = req.headers.get("x-forwarded-proto") || u.protocol.replace(":", "");
  return `${proto}://${host}`;
}

export function actionJson(data: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), { status, headers: actionHeaders({ "Content-Type": "application/json", ...extra }) });
}
/** An error the wallet shows as text: non-2xx with {message}. */
export const actionError = (message: string, status = 400) => actionJson({ message }, status);
export const actionOptions = () => new Response(null, { status: 204, headers: actionHeaders() });

// ---------- input cleaning ----------

export const cleanName = (s: string | null | undefined) => (s || "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
export const cleanNote = (s: string | null | undefined) => (s || "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
/** Returns a dollar amount in [CHIP_MIN_USD, CHIP_MAX_USD], or null when it is not one. */
export function cleanAmount(s: string | null | undefined, fallback = 25): number | null {
  if (s == null || s === "") return fallback;
  const n = Number(s);
  if (!Number.isFinite(n) || n < CHIP_MIN_USD || n > CHIP_MAX_USD) return null;
  return Math.round(n * 100) / 100;
}

// ---------- link builders (the pot page and the done screen import these) ----------

export const potActionUrl = (site: string, slug: string, q: { amount?: number; name?: string; note?: string } = {}) => {
  const p = new URLSearchParams();
  if (q.amount != null) p.set("amount", String(q.amount));
  if (q.name) p.set("name", q.name);
  if (q.note) p.set("note", q.note);
  const s = p.toString();
  return `${site}/api/actions/pot/${encodeURIComponent(slug)}${s ? `?${s}` : ""}`;
};
export const giftActionUrl = (site: string, address: string) => `${site}/api/actions/gift/${encodeURIComponent(address)}`;
/** Solana Pay transaction request: "solana:" + the https link, URL-encoded when it has a query. */
export const solanaPayUrl = (actionUrl: string) => `solana:${actionUrl.includes("?") ? encodeURIComponent(actionUrl) : actionUrl}`;
/** Action URL in the form Blink clients take: solana-action:<url>. */
export const solanaActionUrl = (actionUrl: string) => `solana-action:${actionUrl.includes("?") ? encodeURIComponent(actionUrl) : actionUrl}`;
/** A dial.to link that renders the Blink against devnet. */
export const dialToUrl = (actionUrl: string) => `https://dial.to/?action=${encodeURIComponent(solanaActionUrl(actionUrl))}&cluster=devnet`;

// ---------- spec validator (used by tests and the e2e script) ----------

type J = Record<string, unknown>;
const isObj = (v: unknown): v is J => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => typeof v === "string" && v.length > 0;
const absUrl = (v: unknown) => {
  if (typeof v !== "string") return false;
  try { return new URL(v).protocol === "https:" || new URL(v).protocol === "http:"; } catch { return false; }
};
const LINK_TYPES = ["transaction", "message", "post", "external-link"];
const PARAM_TYPES = ["text", "email", "url", "number", "date", "datetime-local", "checkbox", "radio", "textarea", "select"];

function checkParams(params: unknown, where: string, out: string[]) {
  if (params === undefined) return;
  if (!Array.isArray(params)) return void out.push(`${where}.parameters is not an array`);
  for (const [i, p] of params.entries()) {
    if (!isObj(p) || !str(p.name)) { out.push(`${where}.parameters[${i}].name missing`); continue; }
    if (p.type !== undefined && !PARAM_TYPES.includes(String(p.type))) out.push(`${where}.parameters[${i}].type "${p.type}" is not a spec type`);
    if (p.pattern !== undefined) { try { new RegExp(String(p.pattern)); } catch { out.push(`${where}.parameters[${i}].pattern is not a valid regex`); } }
    if (p.min !== undefined && typeof p.min !== "number" && typeof p.min !== "string") out.push(`${where}.parameters[${i}].min has a bad type`);
    if (p.type === "select" && !Array.isArray(p.options)) out.push(`${where}.parameters[${i}] is a select without options`);
  }
}

/** Checks an ActionGetResponse (also a valid Solana Pay GET: label + icon). Returns the list of problems; empty means it conforms. */
export function validateAction(a: unknown, where = "action"): string[] {
  const out: string[] = [];
  if (!isObj(a)) return [`${where} is not an object`];
  if (a.type !== undefined && !["action", "completed"].includes(String(a.type))) out.push(`${where}.type must be "action" or "completed"`);
  if (!absUrl(a.icon)) out.push(`${where}.icon must be an absolute URL`);
  for (const k of ["title", "description", "label"]) if (!str(a[k])) out.push(`${where}.${k} must be a non-empty string`);
  if (a.disabled !== undefined && typeof a.disabled !== "boolean") out.push(`${where}.disabled must be boolean`);
  if (a.error !== undefined && !(isObj(a.error) && str(a.error.message))) out.push(`${where}.error must be {message}`);
  if (a.links !== undefined) {
    if (!isObj(a.links) || !Array.isArray(a.links.actions)) out.push(`${where}.links.actions must be an array`);
    else {
      for (const [i, l] of a.links.actions.entries()) {
        const w = `${where}.links.actions[${i}]`;
        if (!isObj(l)) { out.push(`${w} is not an object`); continue; }
        if (!str(l.label)) out.push(`${w}.label missing`);
        if (l.type !== undefined && !LINK_TYPES.includes(String(l.type))) out.push(`${w}.type "${l.type}" is not a spec type`);
        if (typeof l.href !== "string" || !(l.href.startsWith("/") || absUrl(l.href))) out.push(`${w}.href must be a URL or a path`);
        checkParams(l.parameters, w, out);
        // every {param} placeholder in the href must be declared
        const names = new Set(Array.isArray(l.parameters) ? l.parameters.map((p) => (isObj(p) ? String(p.name) : "")) : []);
        for (const m of String(l.href).matchAll(/\{([^}]+)\}/g)) if (!names.has(m[1])) out.push(`${w}.href uses {${m[1]}} without a parameter`);
      }
    }
  }
  return out;
}

/** Checks an ActionPostResponse for a transaction Action. */
export function validatePost(p: unknown, where = "post"): string[] {
  const out: string[] = [];
  if (!isObj(p)) return [`${where} is not an object`];
  if (p.type !== undefined && p.type !== "transaction") out.push(`${where}.type must be "transaction"`);
  if (typeof p.transaction !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(p.transaction)) out.push(`${where}.transaction must be base64`);
  if (p.message !== undefined && typeof p.message !== "string") out.push(`${where}.message must be a string`);
  if (p.links !== undefined) {
    const n = isObj(p.links) ? p.links.next : undefined;
    if (!isObj(n)) out.push(`${where}.links.next missing`);
    else if (n.type === "post") { if (!absUrl(n.href) && !(typeof n.href === "string" && n.href.startsWith("/"))) out.push(`${where}.links.next.href must be a URL`); }
    else if (n.type === "inline") out.push(...validateAction(n.action, `${where}.links.next.action`));
    else out.push(`${where}.links.next.type must be "post" or "inline"`);
  }
  return out;
}

/** The headers every Actions response must carry. */
export function validateHeaders(h: Headers): string[] {
  const out: string[] = [];
  if (h.get("access-control-allow-origin") !== "*") out.push("Access-Control-Allow-Origin must be *");
  if (h.get("x-action-version") !== ACTION_VERSION) out.push(`X-Action-Version must be ${ACTION_VERSION}`);
  if (!/^solana:/.test(h.get("x-blockchain-ids") || "")) out.push("X-Blockchain-Ids must name a solana chain");
  if (!/X-Action-Version/i.test(h.get("access-control-allow-headers") || "")) out.push("Allow-Headers must include X-Action-Version");
  return out;
}
