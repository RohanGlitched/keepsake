import { describe, expect, it } from "vitest";
import {
  actionHeaders, cleanAmount, cleanName, cleanNote, dialToUrl, potActionUrl, solanaActionUrl, solanaPayUrl, validateAction, validateHeaders, validatePost,
  ACTION_VERSION, DEVNET_ID,
} from "@/lib/actions";
import { potCard, type PotNow } from "@/lib/actions-card";
import { GET as actionsJson } from "@/app/actions.json/route";

const SITE = "https://keepsake-seven-nu.vercel.app";
const pot = { slug: "priya-arjun-vxam", gift: "G", names: "Priya & Arjun", occasion: "wedding", dateIso: "", basket: "gold", goalUsd: 500, listed: false, organiser: "O", createdTs: 1, chips: [] };
const now = (o: Partial<PotNow> = {}): PotNow => ({ pot, open: true, closed: false, tokenUi: 0.01, usd: 120, local: 10000, fiat: "inr", goalUsd: 500, pct: 24, guests: 3, unlockTs: 0, ...o });

describe("pot Blink GET card", () => {
  it("conforms to the Actions spec, with amount buttons and a parameterised chip-in", () => {
    const c = potCard(SITE, now());
    expect(validateAction(c)).toEqual([]);
    const acts = c.links.actions as { type: string; label: string; href: string; parameters?: { name: string }[] }[];
    expect(acts.filter((a) => a.type === "transaction").length).toBe(4);
    const custom = acts.find((a) => a.parameters);
    expect(custom?.parameters?.map((p) => p.name)).toEqual(["amount", "name", "note"]);
    expect(custom?.href).toContain("{amount}");
    expect(c.description).toMatch(/devnet/i);
    expect(c.description).toMatch(/No real money/);
    expect(c.icon).toMatch(/^https:\/\/.+\.png$/);
  });
  it("shows the viewer's currency when it is not dollars", () => {
    expect(potCard(SITE, now()).description).toMatch(/about /);
    expect(potCard(SITE, now({ fiat: "usd" })).description).not.toMatch(/about /);
  });
  it("is disabled, with an error message, when the pot is closed or opened", () => {
    for (const n of [now({ closed: true }), now({ open: false })]) {
      const c = potCard(SITE, n) as { disabled?: boolean; error?: { message: string } };
      expect(validateAction(c)).toEqual([]);
      expect(c.disabled).toBe(true);
      expect(c.error?.message).toBeTruthy();
    }
  });
  it("doubles as the Solana Pay GET response (label + icon)", () => {
    const c = potCard(SITE, now());
    expect(typeof c.label).toBe("string");
    expect(c.icon.startsWith("https://")).toBe(true);
  });
});

describe("POST response shape", () => {
  const tx = Buffer.from("not a real transaction").toString("base64");
  it("accepts a transaction with a chained post", () => {
    expect(validatePost({ type: "transaction", transaction: tx, message: "hi", links: { next: { type: "post", href: `${SITE}/api/actions/pot/x/thanks` } } })).toEqual([]);
  });
  it("accepts an inline next action", () => {
    expect(validatePost({ transaction: tx, links: { next: { type: "inline", action: { type: "completed", icon: `${SITE}/i.png`, title: "t", description: "d", label: "l" } } } })).toEqual([]);
  });
  it("rejects what the spec rejects", () => {
    expect(validatePost({ transaction: "***" }).length).toBeGreaterThan(0);
    expect(validatePost({ type: "message", transaction: tx }).length).toBeGreaterThan(0);
    expect(validatePost({ transaction: tx, links: { next: { type: "zzz" } } }).length).toBeGreaterThan(0);
    expect(validateAction({ icon: "/x.png", title: "a", description: "b", label: "c" }).length).toBeGreaterThan(0);
    expect(validateAction({ icon: SITE + "/x.png", title: "a", description: "b", label: "c", links: { actions: [{ label: "x", href: "/a?b={c}" }] } }).join()).toMatch(/without a parameter/);
  });
});

describe("headers", () => {
  it("carry CORS, the 2.4 version and the devnet chain id", () => {
    const h = new Headers(actionHeaders());
    expect(validateHeaders(h)).toEqual([]);
    expect(h.get("x-action-version")).toBe(ACTION_VERSION);
    expect(h.get("x-blockchain-ids")).toBe(DEVNET_ID);
    expect(h.get("access-control-allow-methods")).toMatch(/OPTIONS/);
  });
});

describe("links and cleaning", () => {
  it("builds the Solana Pay transaction-request URL, encoded when it has a query", () => {
    const plain = potActionUrl(SITE, "p");
    expect(solanaPayUrl(plain)).toBe(`solana:${plain}`);
    const q = potActionUrl(SITE, "p", { amount: 25 });
    expect(solanaPayUrl(q)).toBe(`solana:${encodeURIComponent(q)}`);
    expect(decodeURIComponent(solanaPayUrl(q).slice(7))).toBe(q);
    expect(solanaActionUrl(q).startsWith("solana-action:")).toBe(true);
    expect(dialToUrl(q)).toContain("cluster=devnet");
  });
  it("clamps amounts and strips markup", () => {
    expect(cleanAmount(null)).toBe(25);
    expect(cleanAmount("10")).toBe(10);
    expect(cleanAmount("0.5")).toBeNull();
    expect(cleanAmount("101")).toBeNull();
    expect(cleanAmount("abc")).toBeNull();
    expect(cleanName("  <b>Rhea</b>\n ")).toBe("b Rhea /b");
    expect(cleanNote("x".repeat(300)).length).toBe(140);
  });
});

describe("actions.json", () => {
  it("maps pot and gift links to the Action routes, with CORS", async () => {
    const r = await actionsJson();
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
    const j = (await r.json()) as { rules: { pathPattern: string; apiPath: string }[] };
    expect(j.rules).toContainEqual({ pathPattern: "/pot/*", apiPath: "/api/actions/pot/*" });
    expect(j.rules).toContainEqual({ pathPattern: "/g/*", apiPath: "/api/actions/gift/*" });
    expect(j.rules).toContainEqual({ pathPattern: "/api/actions/**", apiPath: "/api/actions/**" });
  });
});
