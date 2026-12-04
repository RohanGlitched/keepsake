"use client";
// The gift time machine: pick what, in which currency, and a date up to a year back.
// The pass re-engraves the real price line and counts up what that gift would be worth today.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Pass, { type PassAsset } from "@/components/Pass";
import { FIATS, fiatName, formatFiat, formatPct } from "@/lib/fiat";
import ChoiceSheet from "@/components/flows/ChoiceSheet";
import { TM_ASSETS, indexFor, niceAmount, specOf, tmCompute, type TmSeries } from "@/lib/tm";

const DAY = 86_400_000;
const date = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const PRESETS: [string, number][] = [["1 month ago", 30], ["6 months ago", 182], ["A year ago", 364]];

export default function TimeMachine({ initial, asOf, head }: { initial: TmSeries; asOf: string; head?: React.ReactNode }) {
  const cache = useRef(new Map<string, TmSeries>([[`${initial.asset}.${initial.fiat}`, initial]]));
  const [asset, setAsset] = useState(initial.asset);
  const [cur, setCur] = useState(initial.fiat);
  const [series, setSeries] = useState<TmSeries>(initial);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [start, setStart] = useState(0);
  const [amount, setAmount] = useState(() => niceAmount(initial, 0));
  const [amountText, setAmountText] = useState(() => String(niceAmount(initial, 0)));
  const [shared, setShared] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);

  const load = useCallback(async (a: string, c: string, keepMs?: number) => {
    const key = `${a}.${c}`;
    setErr(null);
    let s = cache.current.get(key) ?? null;
    if (!s) {
      setBusy(true);
      try {
        const r = await fetch(`/api/time-machine?asset=${a}&cur=${c}`);
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Prices are unavailable right now.");
        s = (await r.json()) as TmSeries;
        cache.current.set(key, s);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Prices are unavailable right now.");
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    setAsset(a); setCur(c); setSeries(s);
    setStart(keepMs ? indexFor(s.times, keepMs) : 0);
    if (c !== series.fiat || !keepMs) { const n = niceAmount(s, 0); setAmount(n); setAmountText(String(n)); setBad(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [series.fiat]);

  const n = series.times.length;
  const name = fiatName(cur);
  const r = useMemo(() => tmCompute(series, start, amount, name), [series, start, amount, name]);
  const meta = TM_ASSETS.find((x) => x.id === asset)!;
  const vals = series.local.slice(start);
  const times = series.times.slice(start);
  const up = r.pctLocal >= 0;
  const daysBack = Math.round((series.times[n - 1] - series.times[start]) / DAY);
  const url = typeof window !== "undefined" ? `${location.origin}/time-machine/r/${specOf(asset, cur, r.startMs, amount)}` : "";

  useEffect(() => { setShared(null); }, [asset, cur, start, amount]);

  async function share() {
    const text = `A gift of ${meta.short} from ${date(r.startMs)} would be worth ${formatFiat(r.worth, cur)} today (${formatPct(r.pctLocal)}).`;
    try {
      if (navigator.share) { await navigator.share({ title: "Keepsake time machine", text, url }); setShared("Shared."); return; }
    } catch { /* cancelled */ }
    try { await navigator.clipboard.writeText(url); setShared("Link copied."); } catch { setShared("Copy this link: " + url); }
  }

  return (
    <div className="k-tm">
      <div className="k-tm-controls">
        {head}
        <div className="k-tm-group" role="group" aria-label="What to give">
          <span className="k-tm-label" id="tm-what">What was given</span>
          <div className="chips" aria-labelledby="tm-what">
            {TM_ASSETS.map((a) => (
              <button key={a.id} type="button" className="chip" aria-pressed={asset === a.id} onClick={() => load(a.id, cur, r.startMs)}>{a.short}</button>
            ))}
          </div>
        </div>
        <div className="k-tm-row">
          <label className="field">
            <span className="k-tm-label">In which currency</span>
            <ChoiceSheet title="In which currency" search="Search 73 currencies" value={cur} onChange={(c) => load(asset, c, r.startMs)} items={FIATS.map((f) => ({ code: f.code, label: f.name, sub: f.code.toUpperCase() }))} />
          </label>
          <label className="field">
            <span className="k-tm-label">How much, in {name}</span>
            <input
              className="input" inputMode="decimal" maxLength={12} value={amountText}
              onChange={(e) => {
                setAmountText(e.target.value);
                const t = e.target.value.replace(/,/g, "").trim();
                const v = Number(t);
                if (t !== "" && isFinite(v) && v >= 1 && v <= 10_000_000) { setAmount(v); setBad(null); }
                else setBad(t === "" ? "Type an amount to see the result." : isFinite(v) && v > 10_000_000 ? "That is more than we can show. Use an amount up to 10,000,000. The result below still shows the last amount that worked." : "Use an amount from 1 to 10,000,000, like 2200. The result below still shows the last amount that worked.");
              }}
              aria-label={`Amount in ${name}`} aria-invalid={bad ? true : undefined} aria-describedby={bad ? "tm-bad" : undefined}
            />
            {bad && <span id="tm-bad" className="k-tm-err" role="alert">{bad}</span>}
          </label>
        </div>
        <div className="k-tm-group">
          <label className="k-tm-label" htmlFor="tm-date">Given on <b>{date(r.startMs)}</b></label>
          <input
            id="tm-date" className="k-tm-range" type="range" min={0} max={n - 2} step={1} value={start}
            onChange={(e) => setStart(+e.target.value)}
            aria-valuetext={date(r.startMs)}
          />
          <div className="k-tm-ends"><span>{date(series.times[0])}</span><span>Today</span></div>
          <div className="chips">
            {PRESETS.map(([l, d]) => (
              <button key={l} type="button" className="chip" aria-pressed={Math.abs(daysBack - d) <= 1} onClick={() => setStart(indexFor(series.times, series.times[n - 1] - d * DAY))}>{l}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="k-tm-out" aria-live="polite" aria-busy={busy}>
        <Pass
          key={`${asset}.${cur}`}
          asset={asset as PassAsset} name={meta.short} fiat={cur} values={vals} times={times} given={amount}
          forLine={`${formatFiat(amount, cur)} on ${new Date(r.startMs).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`}
          pill="Then and now" big
        />
        {series.converted && <p className="small muted" role="note">{series.converted.copy ?? "No local price history: shown as the dollar change at today's rate"}</p>}
        <div className="k-tm-res">
          <p className="k-tm-line">
            A gift of {meta.short} on {date(r.startMs)}, {formatFiat(amount, cur)}, would be worth <strong className={up ? "pos" : "neg"}>{formatFiat(r.worth, cur)}</strong> today.
          </p>
          <dl className="k-tm-stats">
            <div><dt>Given</dt><dd>{formatFiat(amount, cur)}</dd></div>
            <div><dt>Worth today</dt><dd>{formatFiat(r.worth, cur)}</dd></div>
            <div><dt>Change in {name}</dt><dd className={up ? "pos" : "neg"}>{formatPct(r.pctLocal)}</dd></div>
            <div><dt>Change in dollars</dt><dd className={r.pctUsd >= 0 ? "pos" : "neg"}>{formatPct(r.pctUsd)}</dd></div>
          </dl>
          {r.gap && <p className="k-tm-gap">{r.gap}</p>}
          {err && <p className="k-tm-err" role="alert">{err}</p>}
          <div className="k-cta">
            <Link href={`/send?basket=${meta.basket}`} className="btn btn-lg">Send one like it</Link>
            <button type="button" className="btn btn-lg btn-quiet" onClick={share}>Share this result</button>
          </div>
          {shared && <p className="small muted" role="status">{shared}</p>}
          <p className="attr">As of {asOf}. <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a></p>
        </div>
      </div>
    </div>
  );
}
