"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Keypair, PublicKey } from "@solana/web3.js";
import GiftBox from "@/components/GiftBox";
import RibbonChart from "@/components/RibbonChart";
import CurrencyPicker from "@/components/CurrencyPicker";
import type { GiftView } from "@/lib/gifts";
import { formatFiat, formatPct, fiatName, COUNTRIES, countryName } from "@/lib/fiat";
import { formatTokenAmount, OUNCE_GRAMS } from "@/lib/amount";
import { claimKeypair, fragmentToSeed, protectSeed } from "@/lib/crypto/claim-key";
import { openNote } from "@/lib/crypto/seal";
import { deviceWallet, phantomWallet, hasPhantom, short, type GiftWallet } from "@/lib/wallet";
import { claimWithKey, post, saveGift } from "@/lib/client";
import { basketFor } from "@/lib/eligibility";
import { BASKETS } from "@/lib/catalogue";
import { asOf } from "@/components/Attr";

type Note = { to?: string; from?: string; message?: string; occasion?: string };
type Phase = "closed" | "untying" | "rising" | "opened";

type Props = {
  view: GiftView;
  viewerCountry: string;
  realToken: { symbol: string; name: string; issuer: string; mint: string } | null;
  verdict: { verdict: string; headline: string; detail: string[] } | null;
  receiptLine: string | null;
  links: { vault: string | null; create: string | null; open: string | null; program: string };
};

const SAMPLE_NOTE: Note = { to: "you", from: "Keepsake", message: "This is a sample. Untie the ribbon to see what someone you give to will see. Every number here is live.", occasion: "sample" };
const fmtDate = (ts: number) => new Date(ts * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
const explorerAddr = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;

export default function GiftClient({ view, viewerCountry, realToken, verdict, receiptLine, links }: Props) {
  const v = view;
  const [seed, setSeed] = useState<Uint8Array | null>(null);
  const [needsPass, setNeedsPass] = useState(false);
  const [pass, setPass] = useState("");
  const [key, setKey] = useState<Keypair | null>(null);
  const [note, setNote] = useState<Note | null>(v.sample ? SAMPLE_NOTE : null);
  const [phase, setPhase] = useState<Phase>(v.state === "opened" ? "opened" : "closed");
  const [state, setState] = useState(v.state);
  const [wallet, setWallet] = useState<GiftWallet | null>(null);
  const [country, setCountry] = useState(v.meta.recipientCountry || viewerCountry);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [proof, setProof] = useState<string | null>(v.meta.openSig ?? null);
  const [count, setCount] = useState(0);
  const [phantom, setPhantom] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const claimDone = useRef<Promise<string | null> | null>(null);

  // Read the key from the #fragment, then drop it from the address bar. It stays in memory only.
  useEffect(() => {
    setPhantom(hasPhantom());
    if (v.sample) return;
    const h = window.location.hash;
    if (h.length > 1) {
      const s = fragmentToSeed(h);
      history.replaceState(null, "", window.location.pathname + window.location.search);
      if (s) setSeed(s);
    }
  }, [v.sample]);

  useEffect(() => {
    if (!seed || v.sample) return;
    (async () => {
      let derived = seed;
      if (v.meta.protected) {
        if (!pass) { setNeedsPass(true); return; }
        derived = await protectSeed(seed, pass);
      }
      const kp = claimKeypair(derived);
      if (v.account && kp.publicKey.toBase58() !== v.account.claimKey) {
        if (v.meta.protected) { setErr("That passphrase doesn't open this gift. Check the card and try again."); setNeedsPass(true); return; }
        setErr("This link doesn't match the gift. Check you copied the whole link.");
        return;
      }
      setNeedsPass(false);
      setErr(null);
      setKey(kp);
      if (v.meta.note) setNote(await openNote<Note>(derived, v.meta.note));
    })();
  }, [seed, pass, v]);

  useEffect(() => {
    if (state !== "sealed") return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [state]);

  const swap = useMemo(() => {
    const b = BASKETS.find((x) => x.id === v.basket.id)!;
    return basketFor(b, country, countryName(country), note?.to);
  }, [country, v.basket.id, note?.to]);

  const getWallet = useCallback(async (kind: "device" | "phantom") => {
    const w = kind === "phantom" ? await phantomWallet() : deviceWallet(true)!;
    setWallet(w);
    return w;
  }, []);

  const runClaim = useCallback(
    (recipient: PublicKey, action: "open" | "accept") => {
      if (v.sample) return Promise.resolve(null);
      if (state === "accepted" || (v.account?.status === "accepted" && action === "open")) {
        return post<{ signature: string }>(`/api/gift/${v.address}`, { action: "release" }).then((r) => r.signature);
      }
      if (!key) return Promise.reject(new Error("This link is missing its key."));
      return claimWithKey({ gift: v.address, key, recipient, action });
    },
    [key, state, v],
  );

  const open = useCallback(
    async (kind: "device" | "phantom") => {
      setErr(null);
      try {
        setBusy("Getting your wallet ready…");
        const w = v.sample ? null : await getWallet(kind);
        setBusy(null);
        claimDone.current = w ? runClaim(w.publicKey, "open").catch((e) => { throw e; }) : Promise.resolve(null);
        claimDone.current
          .then((sig) => {
            if (sig) {
              setProof(sig);
              setState("opened");
              saveGift({ gift: v.address, link: location.pathname, to: note?.to ?? "", basket: v.basket.id, usd: v.meta.usdAtGift, at: Date.now(), kind: v.meta.kind, role: "received" });
            }
          })
          .catch((e: Error) => setErr(e.message));
        setPhase("untying");
      } catch (e) {
        setBusy(null);
        setErr((e as Error).message);
      }
    },
    [getWallet, runClaim, v, note?.to],
  );

  const retry = async () => {
    if (!wallet) return;
    setErr(null);
    setBusy("Trying again…");
    try {
      const sig = await runClaim(wallet.publicKey, "open");
      if (sig) { setProof(sig); setState("opened"); }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const accept = async (kind: "device" | "phantom") => {
    setErr(null);
    setBusy("Binding the gift to your wallet…");
    try {
      const w = await getWallet(kind);
      const sig = await runClaim(w.publicKey, "accept");
      if (sig) { setProof(sig); setState("accepted"); }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const onUntied = useCallback(() => {
    setPhase("rising");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const target = v.valueNow ?? 0;
    if (reduce) { setCount(target); setPhase("opened"); return; }
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 600);
      setCount(target * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    setTimeout(() => setPhase("opened"), 1200);
  }, [v.valueNow]);

  const fiat = v.fiat;
  const cur = fiatName(fiat);
  const to = note?.to || "you";
  const from = note?.from;
  const sealedUntil = v.account?.unlockTs ? v.account.unlockTs : v.meta.unlockTs;
  const sealedLeft = sealedUntil * 1000 - now;
  const isGold = v.basket.family === "gold";
  const grams = isGold ? v.tokenUi * OUNCE_GRAMS : null;
  const what = isGold ? `${grams!.toFixed(2)} g of gold` : v.basket.id === "bitcoin" ? `${formatTokenAmount(v.tokenUi)} bitcoin` : `${formatTokenAmount(v.tokenUi)} ${v.meta.symbol}`;
  const showOpened = phase === "opened" || (phase === "closed" && state === "opened");
  const noKey = !v.sample && !key && !needsPass && (state === "ready" || state === "sealed");

  return (
    <>
      {v.sample && (
        <div className="notice-bar" style={{ background: "var(--foil)" }}>
          <div className="col" style={{ padding: "8px 20px" }}>Sample gift: nothing is sent and no wallet is made. The numbers are live.</div>
        </div>
      )}

      {/* The stage: box on the tissue table, primary action straight after it */}
      <section className="table-band gift-stage" aria-live="polite">
        <div className="col">
          {!showOpened && (
            <>
              <div className="gift-object">
                <GiftBox
                  values={v.ribbon.values}
                  bowAt={v.ribbon.bowAt}
                  family={v.basket.family}
                  untie={phase !== "closed"}
                  onUntied={onUntied}
                  sealed={state === "sealed"}
                  label={`A gift box for ${to}. Its ribbon is the price of ${v.basket.short} in ${cur}; the bow sits on the day it was given.`}
                />
                {phase === "rising" && (
                  <div className="rise-card">
                    <span className="faint small">For {to}</span>
                    <span className="big-amount">{formatFiat(count, fiat)}</span>
                    <span className="muted">of {v.basket.short}</span>
                  </div>
                )}
              </div>
              {phase === "closed" && (
                <span className="tag gift-tag">
                  <span className="faint small">{from ? `From ${from}` : v.meta.occasion ? occasionLabel(v.meta.occasion) : "A gift"}</span>
                  <strong>For {to}</strong>
                </span>
              )}
            </>
          )}

          {phase === "closed" && !showOpened && (
            <div className="gift-actions">
              {needsPass && (
                <div className="field">
                  <label htmlFor="pass">This card has a passphrase. Type it as it&apos;s written.</label>
                  <input id="pass" className="input" autoComplete="off" onKeyDown={(e) => e.key === "Enter" && setPass((e.target as HTMLInputElement).value)} onBlur={(e) => setPass(e.target.value)} />
                  <button className="btn btn-quiet btn-sm" onClick={() => setPass((document.getElementById("pass") as HTMLInputElement).value)}>Check passphrase</button>
                </div>
              )}

              {state === "ready" && (key || v.sample) && (
                <>
                  {!v.sample && (
                    <div className="field">
                      <label htmlFor="country">I live in</label>
                      <select id="country" className="select" value={country} onChange={(e) => setCountry(e.target.value)}>
                        {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                      </select>
                      {!swap.ok && <span className="hint">{swap.reason} In practice mode the practice token is delivered as is; on mainnet it converts in the same step.</span>}
                    </div>
                  )}
                  <button className="btn btn-primary btn-lg btn-block" onClick={() => open("device")} disabled={!!busy}>
                    {busy ?? "Open your gift"}
                  </button>
                  <p className="small muted" style={{ textAlign: "center" }}>
                    {v.sample ? "Tap to untie the ribbon." : "We make a wallet on this phone for you. No seed phrase, no fees. Email sign-in arrives with the mainnet launch."}
                  </p>
                  {phantom && !v.sample && <button className="link-btn" onClick={() => open("phantom")}>I already have Phantom: open it there</button>}
                </>
              )}

              {state === "sealed" && (
                <div className="slip status-card" style={{ textAlign: "center" }}>
                  <span className="seal" style={{ justifyContent: "center" }}>
                    <SealIcon /> Sealed until {fmtDate(sealedUntil)} (UTC)
                  </span>
                  <p className="tabular big-amount" style={{ fontSize: 36 }}>{countdown(sealedLeft)}</p>
                  {key && <>
                    <p className="muted small">Accept it now and it&apos;s bound to your wallet: nobody else can open it, even with this link. It opens itself on the day.</p>
                    <button className="btn btn-primary btn-block" onClick={() => accept("device")} disabled={!!busy}>{busy ?? "Accept it now"}</button>
                  </>}
                </div>
              )}

              {state === "accepted" && (
                <div className="slip status-card" style={{ textAlign: "center" }}>
                  <p>Accepted{v.account?.recipient ? ` by wallet ${short(v.account.recipient)}` : ""}. Nobody else can open it now.</p>
                  {sealedLeft > 0 ? (
                    <p className="muted">It opens itself on {fmtDate(sealedUntil)} (UTC), in {countdown(sealedLeft)}.</p>
                  ) : (
                    <button className="btn btn-primary btn-lg btn-block" onClick={() => open("device")} disabled={!!busy}>Open your gift</button>
                  )}
                  {proof && <a className="small" href={explorerTx(proof)} target="_blank" rel="noreferrer">See the accept transaction</a>}
                </div>
              )}

              {noKey && (
                <div className="error-box">
                  <p><strong>This link is missing its key.</strong> The key is the part after # in the link you were sent. Ask the sender to copy the whole link, or scan the card again.</p>
                </div>
              )}
              {state === "cancelled" && <StatusNote title="The sender cancelled this gift" text="The tokens went back to them. If you think this is a mistake, ask them to send it again." />}
              {state === "paused" && <StatusNote title="The issuer has paused this token" text="Transfers are paused by the token's issuer, so the gift can't move right now. It's still safe in its vault; try again later." />}
              {state === "emptied" && <StatusNote title="The issuer took this gift back" text="The token's issuer used its power to move or burn tokens, and this vault is empty. The vault's history on the explorer shows the transaction." />}
              {state === "gone" && <StatusNote title="This gift has already been opened" text="Someone opened it with this link. If it wasn't you, tell the sender: they can see which wallet opened it." />}
              {err && <div className="error-box" role="alert"><p>{err}</p></div>}
            </div>
          )}

          {phase !== "closed" && !showOpened && err && (
            <div className="gift-actions">
              <div className="error-box" role="alert"><p>{err} Your gift is still safe in its vault.</p></div>
              <button className="btn btn-primary btn-block" onClick={retry} disabled={!!busy}>{busy ?? "Try again"}</button>
            </div>
          )}

          {showOpened && <Opened v={v} proof={proof} wallet={wallet} links={links} note={note} err={err} retry={retry} busy={busy} />}
        </div>
      </section>

      {/* What's inside (before opening) */}
      {!showOpened && (
        <section className="section">
          <div className="col stack">
            <h2>What&apos;s inside</h2>
            <p className="big-amount" style={{ fontSize: 36 }}>{formatFiat(v.valueNow, fiat)} <span className="muted" style={{ fontFamily: "var(--font-text)", fontSize: 18 }}>of {v.basket.short}</span></p>
            {v.pctSinceFiat != null && (
              <p className="muted">
                {formatPct(v.pctSinceFiat)} since it was given on {fmtDate(v.meta.createdTs)}, counted in {cur}
                {v.pctSinceUsd != null && fiat !== "usd" ? `; ${formatPct(v.pctSinceUsd)} in dollars` : ""}.
              </p>
            )}
            <p>{v.basket.what}</p>
            <div className="row"><CurrencyPicker value={fiat} /></div>
            <p className="attr">As of {asOf(v.fetchedAt) ?? "now"}. <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a></p>
          </div>
        </section>
      )}

      <section className="section">
        <div className="col stack">
          <h2>Is this safe?</h2>
          <dl className="plain-list">
            <div><dt>Where it waits</dt><dd>In a vault on Solana that belongs to the gift. Only the key in your link can open it{sealedUntil ? ", and only after its date" : ""}.</dd></div>
            <div><dt>What you need</dt><dd>Nothing. No app, no seed phrase, no fees: Keepsake pays the network fee to open it.</dd></div>
            <div><dt>What it is</dt><dd>{realToken ? `${realToken.name}, issued by ${realToken.issuer}. It tracks the real price but isn't the share itself.` : v.basket.what}{v.meta.cluster === "devnet" ? " This one is a practice gift on Solana devnet: a practice token priced off the real one." : ""}</dd></div>
            <div><dt>Is the token real?</dt><dd>{verdict ? verdict.headline : "Checked against Coingecko's issuer list when shown."}</dd></div>
          </dl>
          <p><Link href="/docs#safety">Read the safety notes</Link></p>
        </div>
      </section>
    </>
  );
}

function Opened({ v, proof, wallet, links, note, err, retry, busy }: { v: GiftView; proof: string | null; wallet: GiftWallet | null; links: Props["links"]; note: Note | null; err: string | null; retry: () => void; busy: string | null }) {
  const fiat = v.fiat;
  const cur = fiatName(fiat);
  const isGold = v.basket.family === "gold";
  const pending = !v.sample && !proof && !err;
  return (
    <div className="opened-grid" style={{ width: "100%" }}>
      <div className="opened-hero" style={{ textAlign: "left" }}>
        <span className="faint">For {note?.to || "you"}{note?.from ? `, from ${note.from}` : ""}</span>
        <span className="big-amount">{formatFiat(v.valueNow, fiat)}</span>
        <span className="muted">
          of {v.basket.short} ({isGold ? `${(v.tokenUi * OUNCE_GRAMS).toFixed(2)} g, ` : ""}{formatTokenAmount(v.tokenUi)} {v.meta.cluster === "devnet" && !v.sample ? `practice ${v.meta.symbol}` : v.meta.symbol})
        </span>
        {v.pctSinceFiat != null && (
          <span>
            <span className={v.pctSinceFiat >= 0 ? "chg up" : "chg down"} style={{ fontSize: 16 }}>{formatPct(v.pctSinceFiat)} counted in {cur}</span>
            {v.pctSinceUsd != null && fiat !== "usd" && <span className="muted"> and {formatPct(v.pctSinceUsd)} in dollars since {new Date(v.meta.createdTs * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}</span>}
          </span>
        )}
      </div>
      <RibbonChart points={v.ribbon.points} fiat={fiat} family={v.basket.family} scale={v.tokenUi} giftIndex={0} animate label={`Your gift's value in ${cur} since the day it was given`} />
      <p className="attr">Your gift&apos;s value each day since it was given, in {cur}. <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a></p>

      {pending && <p className="muted" role="status">Sealing it to your wallet…</p>}
      {err && !v.sample && (
        <div className="stack">
          <div className="error-box" role="alert"><p>{err} Your gift is still safe in its vault.</p></div>
          <button className="btn btn-primary" onClick={retry} disabled={!!busy}>{busy ?? "Try again"}</button>
        </div>
      )}
      {proof && (
        <p className="seal"><SealIcon /> In your wallet{wallet ? ` (${short(wallet.publicKey)})` : ""}. <a href={explorerTx(proof)} target="_blank" rel="noreferrer">See the transaction</a></p>
      )}

      {note?.message && (
        <div className="note-card">
          <p className="hand">{note.message}</p>
          {note.from && <p className="hand" style={{ marginTop: 8 }}>{note.from}</p>}
        </div>
      )}

      {v.yearAgo && (
        <div className="slip">
          <h3>If it had been given a year ago</h3>
          <p className="muted">
            The same gift would be worth <strong className="tabular">{formatFiat(v.yearAgo.value, fiat)}</strong> today ({formatPct(v.yearAgo.pctFiat)} counted in {cur}
            {v.yearAgo.pctUsd != null && fiat !== "usd" ? `, ${formatPct(v.yearAgo.pctUsd)} in dollars` : ""}).
            {v.yearAgo.pctUsd != null && fiat !== "usd" && Math.abs(v.yearAgo.pctFiat - v.yearAgo.pctUsd) > 1 ? ` The gap is the ${cur} moving against the dollar.` : ""}
          </p>
        </div>
      )}

      <div className="stack">
        <h3>What you can do with it</h3>
        <ul className="plain-list" style={{ listStyle: "none", padding: 0 }}>
          <li><strong>Keep it.</strong> <span className="muted">It stays in your wallet and this page shows its value in your currency whenever you come back.</span></li>
          <li><strong>Turn it into dollars.</strong> <span className="muted">One free conversion to USDC. Arrives with the mainnet launch; practice tokens have no market.</span></li>
          <li><strong>Send dollars to an exchange.</strong> <span className="muted">Paste a Solana USDC deposit address. Arrives with the mainnet launch.</span></li>
        </ul>
      </div>

      <dl className="kv">
        {wallet && <><dt>Your wallet</dt><dd><a href={explorerAddr(wallet.publicKey.toBase58())} target="_blank" rel="noreferrer">{wallet.publicKey.toBase58()}</a> <span className="faint small">({wallet.label})</span></dd></>}
        {links.vault && <><dt>The gift&apos;s vault</dt><dd><a href={links.vault} target="_blank" rel="noreferrer">{v.address}</a></dd></>}
        {links.create && <><dt>Wrapped</dt><dd><a href={links.create} target="_blank" rel="noreferrer">Transaction</a></dd></>}
        <dt>Why this token</dt>
        <dd>{v.meta.receiptHash ? <Link href={`/r/${v.meta.receiptHash}`}>See the receipt</Link> : "The sample uses SPYx, today's pick for the S&P 500."}</dd>
      </dl>
    </div>
  );
}

function StatusNote({ title, text }: { title: string; text: string }) {
  return (
    <div className="slip status-card">
      <h3>{title}</h3>
      <p className="muted">{text}</p>
    </div>
  );
}

function SealIcon() {
  return (
    <svg viewBox="0 0 26 26" aria-hidden="true">
      <circle cx="13" cy="13" r="12" fill="var(--foil)" />
      <circle cx="13" cy="13" r="9" fill="none" stroke="var(--card)" strokeOpacity=".6" strokeDasharray="2 2" />
      <path d="M8.5 13.5l3 3 6-6.5" fill="none" stroke="var(--card)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function countdown(ms: number) {
  if (ms <= 0) return "today";
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return d > 0 ? `${d} ${d === 1 ? "day" : "days"} ${h} h` : `${h} h ${m} min`;
}

function occasionLabel(o: string) {
  return ({ birthday: "A birthday gift", wedding: "A wedding gift", baby: "For the new baby", graduation: "A graduation gift", "thank-you": "A thank-you", anniversary: "A work anniversary gift", "just-because": "A gift", sample: "A sample gift" } as Record<string, string>)[o] ?? "A gift";
}
