"use client";
import { useState } from "react";
import Link from "next/link";
import Pass from "@/components/Pass";
import { MarkGlyph } from "@/components/Pass";
import { formatFiat, formatPct } from "@/lib/fiat";
import { Icon } from "./Ui";

export type Series = Record<string, { values: number[]; times: number[] }>;
const NAMES: Record<string, string> = { inr: "rupees", aed: "dirhams", gbp: "pounds", ngn: "naira", usd: "dollars" };

/** A phone showing the recipient's gift page: sealed, then opened, in any of five currencies. */
export default function PhoneDemo({ series, usd = 50, why }: { series: Series; usd?: number; why: string }) {
  const curs = Object.keys(series);
  const [cur, setCur] = useState(curs[0]);
  const [state, setState] = useState<"sealed" | "opened">("sealed");
  const s = series[cur];
  const u = series.usd;
  const units = usd / u.values[0];
  const given = units * s.values[0];
  const now = units * s.values[s.values.length - 1];
  const pct = (s.values[s.values.length - 1] / s.values[0] - 1) * 100;
  const pctUsd = (u.values[u.values.length - 1] / u.values[0] - 1) * 100;
  const f = (v: number) => formatFiat(v, cur);
  return (
    <div className="k-phonewrap">
      <div className="seg" role="group" aria-label="Gift state">
        <button type="button" aria-pressed={state === "sealed"} onClick={() => setState("sealed")}>Sealed</button>
        <button type="button" aria-pressed={state === "opened"} onClick={() => setState("opened")}>Opened</button>
      </div>
      <div className="k-phone">
        <div className="k-screen">
          <div className="gp">
            <div className="gp-bar">
              <span className="logo"><span className="mark" aria-hidden="true"><MarkGlyph /></span>Keepsake</span>
              <small>For Meera</small>
            </div>
            <div>
              <h3 className="gp-h">Priya sent you a gift</h3>
              <p className="gp-sub">For your first year together. Sealed a year ago, from Dubai.</p>
            </div>
            <div className="gp-cur" role="group" aria-label="Show the gift in">
              {curs.map((c) => (
                <button key={c} type="button" aria-pressed={c === cur} onClick={() => setCur(c)}>{c.toUpperCase()}</button>
              ))}
            </div>
            <Pass asset="sp" values={s.values} times={s.times} fiat={cur} given={given} state={state} forLine="For Meera, from Priya" big sealedNote={["Opens today"]} />
            {state === "sealed" ? (
              <>
                <button type="button" className="btn btn-lg btn-block" onClick={() => setState("opened")}>Open your gift</button>
                <p className="gp-small">Nothing to install. We set up a place to hold it on your phone.</p>
                <div className="notice"><Icon name="clock" /><span>Opens today. Until then it sits in a vault that only this link can open.</span></div>
              </>
            ) : (
              <>
                <dl className="gp-stats">
                  <div><dt>Given a year ago</dt><dd>{f(given)}</dd></div>
                  <div><dt>Worth today</dt><dd>{f(now)}</dd></div>
                  <div><dt>Change in {NAMES[cur] ?? cur.toUpperCase()}</dt><dd className={pct >= 0 ? "pos" : "neg"}>{formatPct(pct)}</dd></div>
                  <div><dt>Change in dollars</dt><dd className={pctUsd >= 0 ? "pos" : "neg"}>{formatPct(pctUsd)}</dd></div>
                </dl>
                <p className="gp-msg">&ldquo;Start your first portfolio together. Happy anniversary, Meera.&rdquo;<small>Priya, Dubai</small></p>
                <div className="notice"><Icon name="shield" /><span><b>Why this one.</b> {why}</span></div>
                <Link href="/g/sample" className="btn btn-quiet btn-block">Open the live sample gift</Link>
              </>
            )}
            <p className="gp-small">Prices and history: <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a></p>
          </div>
        </div>
      </div>
    </div>
  );
}
