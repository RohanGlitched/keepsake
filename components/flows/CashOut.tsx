"use client";
// The receiver's ending: "if this were real, selling today returns about X after costs" from a read-only
// Jupiter sell quote (via /api/quote), plain steps, and a practice cash-out receipt. Nothing is sold.
import { useEffect, useRef, useState } from "react";
import { countryName, fiatForCountry, fiatName, formatFiat } from "@/lib/fiat";
import Details from "./Details";
import { fiatWord } from "./copy";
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

const BANK: Record<string, string> = { IN: "UPI or a bank transfer", NG: "a bank transfer", AE: "a bank transfer", PH: "GCash or a bank transfer", KE: "M-Pesa or a bank transfer", ID: "a bank transfer or e-wallet", GB: "a bank transfer", US: "a bank transfer (ACH)" };

export default function CashOut({ q, state, load, usdNow, valueNow, fiat, country, tokenLabel }: { q: GiftQuote | null; state: "idle" | "loading" | "done" | "fail"; load: () => void; usdNow: number | null; valueNow: number | null; fiat: string; country: string; tokenLabel: string }) {
  const [shown, setShown] = useState(false);
  const rHead = useRef<HTMLHeadingElement>(null);
  // The button unmounts when pressed: move focus to the result so a keyboard user is not sent back to the top.
  useEffect(() => { if (shown) rHead.current?.focus({ preventScroll: true }); }, [shown]);
  const co = q?.cashOut;
  const at = co?.fetchedAt ? new Date(co.fetchedAt) : null;
  const cn = countryName(country);
  const local = fiatWord(fiatName(fiatForCountry(country))).many;
  const bank = BANK[country] ?? "your bank's usual transfer";
  // Never show more than the gift is worth: a quote a cent above the gift is rounding, not a gain.
  const getUsd = co ? Math.min(co.receiveUsd, co.usd) : 0;
  return (
    <div className="fl-cash">
      <p className="muted">Selling means swapping the gift for dollars on Solana, then moving those dollars to a bank. Nothing is sold in this practice version, but here is what it would look like.</p>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        {!shown && <button className="btn btn-quiet" onClick={() => { load(); setShown(true); }}>Try a practice cash-out</button>}
      </div>
      <Details title={`Show me how, in ${cn}`}>
        <ol className="fl-steps-n">
          <li><span><strong>Sell the gift for dollars.</strong> In the real version this is one button that shows the cost first. Today, the practice button above shows what the sale would pay.</span></li>
          <li><span><strong>Open an exchange app that serves {cn}</strong> and accepts USDC on the Solana network. Choose Deposit, then USDC, then Solana, and copy the address it shows. Send your dollars to that address.</span></li>
          <li><span><strong>Sell the USDC for {local}</strong> inside the exchange, and withdraw to your bank with {bank}.</span></li>
        </ol>
        <p className="small muted">Exchanges differ by country and change their rules, so check that yours accepts USDC on Solana before you send anything. Keepsake does not run an exchange and earns nothing from this step.</p>
      </Details>
      {shown && (
        <div className="fl-receipt" role="status" aria-live="polite" style={{ minHeight: 168 }}>
          <h4 ref={rHead} tabIndex={-1} className="stamp" style={{ margin: 0, fontSize: "inherit", outline: "none" }}>Practice cash-out. Nothing was sold.</h4>
          {state === "loading" && <span className="muted">Asking the market what it would pay…</span>}
          {state === "fail" && <span className="muted">The market quote is not available right now. Try again in a minute.</span>}
          {state === "done" && co && (
            <>
              <div className="rrow"><span>The gift today</span><span>{formatFiat(valueNow, fiat)}{usdNow != null && fiat !== "usd" ? ` (about $${usdNow.toFixed(2)})` : ""}</span></div>
              <div className="rrow"><span>Cost of selling</span><span>{co.costPct <= 0.05 ? "about nothing" : `${co.costPct.toFixed(2)}%`}</span></div>
              <div className="rrow tot"><span>You would get about</span><span>${getUsd.toFixed(2)}</span></div>
              <span className="small muted">
                If this were real, selling today gives about ${getUsd.toFixed(2)} in dollars after costs, from the live market for {tokenLabel || "this token"}
                {co.route ? ` (through ${co.route})` : ""}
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
