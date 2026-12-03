import { basketById, PRACTICE } from "./catalogue";
import { formatFiat } from "./fiat";
import type { PotMeta } from "./store";
import { CHIP_PRESETS, potActionUrl } from "./actions";

// The pot card as an ActionGetResponse. Pure (no RPC), so the tests can validate it.
export type PotNow = {
  pot: PotMeta; open: boolean; closed: boolean; tokenUi: number; usd: number | null; local: number | null; fiat: string;
  goalUsd: number | null; pct: number | null; guests: number; unlockTs: number;
};

export const usd0 = (n: number | null) => (n == null ? "unknown" : `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`);

/** The pot card as an ActionGetResponse. Also a valid Solana Pay GET (label + icon). */
export function potCard(site: string, n: PotNow) {
  const b = basketById(n.pot.basket)!;
  const p = PRACTICE[n.pot.basket];
  const slug = n.pot.slug;
  const goal = n.goalUsd ? ` of a ${usd0(n.goalUsd)} goal${n.pct != null ? ` (${n.pct}%)` : ""}` : "";
  const local = n.fiat !== "usd" && n.local != null ? ` (about ${formatFiat(n.local, n.fiat)})` : "";
  const sealed = n.unlockTs * 1000 > Date.now() ? ` Sealed until ${new Date(n.unlockTs * 1000).toISOString().slice(0, 10)}.` : "";
  const base = {
    icon: `${site}/api/actions/og/pot/${encodeURIComponent(slug)}.png`,
    title: `${n.pot.names}: chip in`,
    label: "Chip in",
  };
  const see = { type: "external-link", label: "See the pot and the wall", href: `${site}/pot/${encodeURIComponent(slug)}` };
  if (!n.open || n.closed) {
    return {
      type: "action", ...base, disabled: true,
      description: `${usd0(n.usd)} of ${b.short} from ${n.guests} ${n.guests === 1 ? "guest" : "guests"}${local}. ${n.open ? "The organiser has closed this pot to new chip-ins." : "This pot has been opened."}`,
      error: { message: n.open ? "The organiser closed this pot to new chip-ins." : "This pot has been opened already." },
      links: { actions: [see] },
    };
  }
  return {
    type: "action", ...base,
    description:
      `${usd0(n.usd)}${goal} of ${b.short} so far${local}, from ${n.guests} ${n.guests === 1 ? "guest" : "guests"}.${sealed} ` +
      `Chip in from your phone: the pot buys a slice of ${b.short} that the couple opens together. ` +
      `Practice mode on Solana devnet: you chip in ${p.symbol}, a practice token priced from the live ${b.short} price. No real money moves. Our fee wallet pays the network fee.`,
    links: {
      actions: [
        ...CHIP_PRESETS.map((a) => ({ type: "transaction", label: `Chip in $${a}`, href: potActionUrl(site, slug, { amount: a }) })),
        {
          type: "transaction", label: "Chip in",
          href: `${potActionUrl(site, slug)}?amount={amount}&name={name}&note={note}`,
          parameters: [
            { type: "number", name: "amount", label: "Amount in dollars (1 to 100)", required: true, min: 1, max: 100 },
            { type: "text", name: "name", label: "Your name on the wall (optional)", required: false },
            { type: "textarea", name: "note", label: "A note for the couple (optional)", required: false },
          ],
        },
        see,
      ],
    },
  };
}

