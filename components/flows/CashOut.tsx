"use client";
// The receiver's ending: "if this were real, selling today returns about X after costs" from a read-only
// Jupiter sell quote (via /api/quote), plain steps, and a practice cash-out receipt. Nothing is sold.
import { useState } from "react";
import { formatFiat } from "@/lib/fiat";
import "./flows.css";

export type GiftQuote = {
  status: string;
  chosen?: string;
  heldBy?: { count: number | null; top10Pct: number | null } | null;
  cashOut?: { usd: number; receiveUsd: number; costPct: number; route: string; fetchedAt?: number } | null;
};

/** Reads the live quote for a gift: holders and the sell quote. Called once, when the gift is opened. */
export function useGiftQuote(basket: string, usd: number | null, country: string, fiat: string) {
  const [q, setQ] = useState<GiftQuote | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "done" | "fail">("idle");
  const load = () => {
    if (state === "loading" || state === "done" || !usd) return;
    setState("loading");
    const amount = Math.min(100, Math.max(5, usd));
    fetch(`/api/quote?basket=${basket}&usd=${amount.toFixed(2)}&country=${country || "IN"}&rfiat=${fiat}&cashout=${usd.toFixed(2)}`)
      .then((r) => r.json())
      .then((j) => { setQ((j?.data ?? j) as GiftQuote); setState("done"); })
      .catch(() => setState("fail"));
  };
  return { q, state, load };
}

export default function CashOut({ q, state, load, usdNow, valueNow, fiat, tokenLabel }: { q: GiftQuote | null; state: "idle" | "loading" | "done" | "fail"; load: () => void; usdNow: number | null; valueNow: number | null; fiat: string; tokenLabel: string }) {
  const [shown, setShown] = useState(false);
  const co = q?.cashOut;
  const at = co?.fetchedAt ? new Date(co.fetchedAt) : null;
  return (
    <div className="fl-card fl-cash">
      <h3>Turn it into money</h3>
      <p className="muted">Selling means swapping the gift for dollars on Solana, then moving those dollars to a bank or an exchange. This is how it goes.</p>
      <ol className="fl-steps-n">
        <li><span><strong>Sell it for dollars.</strong> One tap. You see the cost first and confirm.</span></li>
        <li><span><strong>Send the dollars to an exchange or bank app</strong> that accepts USDC on Solana. It gives you a deposit address to paste.</span></li>
        <li><span><strong>Withdraw to your bank</strong> in your own currency, the way you normally do.</span></li>
      </ol>
      {!shown ? (
        <button className="btn btn-quiet" onClick={() => { load(); setShown(true); }}>Try a practice cash-out</button>
      ) : (
        <div className="fl-receipt" role="status" aria-live="polite">
          <span className="stamp">Practice cash-out. Nothing was sold.</span>
          {state === "loading" && <span className="muted">Asking the market what it would pay…</span>}
          {state === "fail" && <span className="muted">The market quote is not available right now. Try again in a minute.</span>}
          {state === "done" && co && (
            <>
              <div className="rrow"><span>The gift today</span><span>{formatFiat(valueNow, fiat)}{usdNow != null && fiat !== "usd" ? ` (about $${usdNow.toFixed(2)})` : ""}</span></div>
              <div className="rrow"><span>Cost of selling</span><span>{co.costPct <= 0.005 ? "about nothing" : `${co.costPct.toFixed(2)}%`}</span></div>
              <div className="rrow tot"><span>You would get about</span><span>${co.receiveUsd.toFixed(2)}</span></div>
              <span className="small muted">
                If this were real, selling today gives about ${co.receiveUsd.toFixed(2)} in dollars after costs. Priced on the real {tokenLabel || "token"}
                {co.route ? `, through ${co.route}` : ""}
                {at ? `, at ${at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC` : ""}. Practice gifts cannot be sold, so no money moved.
              </span>
            </>
          )}
          {state === "done" && !co && <span className="muted">There is no market quote for this token right now, so there is nothing to show. Nothing was sold.</span>}
        </div>
      )}
    </div>
  );
}
