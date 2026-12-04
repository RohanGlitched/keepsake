"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Keypair, PublicKey } from "@solana/web3.js";
import { assetForBasket } from "@/components/Pass";
import type { GiftView } from "@/lib/gifts";
import { formatFiat, formatPct, fiatName, COUNTRIES, countryName } from "@/lib/fiat";
import { formatTokenAmount, OUNCE_GRAMS } from "@/lib/amount";
import { claimKeypair, fragmentToSeed, protectSeed } from "@/lib/crypto/claim-key";
import { openNote } from "@/lib/crypto/seal";
import { phantomWallet, hasPhantom, deviceWallet, short, type GiftWallet } from "@/lib/wallet";
import { RecipientWalletProvider, useRecipientWallet } from "@/lib/wallet/recipient";
import { claimWithKey, post, saveGift, savedGifts } from "@/lib/client";
import { basketFor } from "@/lib/eligibility";
import { BASKETS, PRACTICE } from "@/lib/catalogue";
import { asOf } from "@/components/Attr";
import { fiatWord, fmtDate, occasionGift, PLAIN, PRACTICE_LINE } from "@/components/flows/copy";
import GrowthInsight, { FourHomes } from "@/components/flows/GrowthInsight";
import CurrencyChips from "@/components/flows/CurrencyChips";
import Details from "@/components/flows/Details";
import IssuerNote from "@/components/flows/IssuerNote";
import ResendHelp from "@/components/flows/ResendHelp";
import CapabilityBanner from "@/components/flows/CapabilityBanner";
import GiftStage from "@/components/flows/GiftStage";
import HistoryChart from "@/components/flows/HistoryChart";
import CashOut, { useGiftQuote } from "@/components/flows/CashOut";
import SavePicture from "@/components/flows/SavePicture";
import VerifyOnChain from "@/components/VerifyOnChain";
import "@/components/flows/flows.css";

type Note = { to?: string; from?: string; message?: string; occasion?: string };
type Phase = "closed" | "opening" | "opened";
type RW = ReturnType<typeof useRecipientWallet>;

type Props = {
  view: GiftView;
  viewerCountry: string;
  realToken: { symbol: string; name: string; issuer: string; mint: string } | null;
  verdict: { verdict: string; headline: string; detail: string[] } | null;
  receiptLine: string | null;
  links: { vault: string | null; create: string | null; open: string | null; program: string };
  homes: { code: string; value: number | null }[];
};

const SAMPLE_NOTE: Note = { to: "Meera", from: "Priya", message: "Happy first year together, Meera. Here is a small slice of something real, from Dubai.", occasion: "sample" };
const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
const explorerAddr = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;
const stashKey = (addr: string) => `keepsake.seed.${addr}`;

export default function GiftClient(p: Props) {
  return (
    <RecipientWalletProvider>
      <GiftInner {...p} />
    </RecipientWalletProvider>
  );
}

function GiftInner({ view, viewerCountry, realToken, verdict, links, homes }: Props) {
  const v = view;
  const rw = useRecipientWallet();
  const [seed, setSeed] = useState<Uint8Array | null>(null);
  const [needsPass, setNeedsPass] = useState(false);
  const [pass, setPass] = useState("");
  const [passDraft, setPassDraft] = useState("");
  const [key, setKey] = useState<Keypair | null>(null);
  const [note, setNote] = useState<Note | null>(v.sample ? SAMPLE_NOTE : null);
  const [phase, setPhase] = useState<Phase>(v.state === "opened" ? "opened" : "closed");
  const [state, setState] = useState(v.state);
  const [wallet, setWallet] = useState<GiftWallet | null>(null);
  const [country, setCountry] = useState(v.meta.recipientCountry || viewerCountry);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [proof, setProof] = useState<string | null>(v.meta.openSig ?? null);
  const [phantom, setPhantom] = useState(false);
  const [addr, setAddr] = useState("");
  const [keepPending, setKeepPending] = useState(false);
  const [showCountry, setShowCountry] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const [keyChecked, setKeyChecked] = useState(false);
  const [openedHere, setOpenedHere] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [owner, setOwner] = useState<GiftWallet | null>(null);
  const keepRef = useRef<HTMLDivElement>(null);
  const [sandbox, setSandbox] = useState<string | null>(null);
  const warm = rw.warm;
  const [now, setNow] = useState(() => Date.now());
  const h1Ref = useRef<HTMLHeadingElement>(null);
  const signRef = useRef<HTMLHeadingElement>(null);
  const quote = useGiftQuote(v.basket.id, v.usdNow, country, v.fiat);

  // Read the key from the #fragment, then drop it from the address bar. It also waits in this tab's
  // session storage, so a reload (or a chat app's in-app browser reloading the page) does not lose it.
  useEffect(() => {
    setHydrated(true);
    setPhantom(hasPhantom());
    if (v.sample) { setKeyChecked(true); return; }
    let s: Uint8Array | null = null;
    const h = window.location.hash;
    if (h.length > 1) {
      s = fragmentToSeed(h);
      history.replaceState(null, "", window.location.pathname + window.location.search);
      if (s) { try { sessionStorage.setItem(stashKey(v.address), h); } catch {} }
    } else {
      try { const st = sessionStorage.getItem(stashKey(v.address)); if (st) s = fragmentToSeed(st); } catch {}
    }
    if (s) setSeed(s);
    setKeyChecked(true);
    let mineHere = false;
    try { mineHere = savedGifts().some((g) => g.gift === v.address && g.role === "received"); setOpenedHere(mineHere); } catch {}
    // A page served from cache can still say "sealed" after this browser kept the gift: ask the chain once, and trust it.
    if (s && mineHere && v.state !== "opened") {
      fetch(`/api/gift/${v.address}`, { cache: "no-store" }).then((r) => r.json()).then((j) => {
        const d = j?.data ?? j;
        if (d && d.account === null) {
          setState("opened"); setPhase("opened");
          const dw = deviceWallet(false);
          if (dw) setOwner(dw);
        }
      }).catch(() => {});
    }
    // Back again after "Keep it on this phone": the wallet this phone made is the one that opened the gift.
    if (v.state === "opened") {
      try {
        const dw = deviceWallet(false);
        const by = v.meta.openedBy;
        if (dw && by && by === dw.publicKey.toBase58()) setOwner(dw);
      } catch {}
    }
  }, [v.sample, v.address, v.state, v.meta.openedBy]);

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
        if (v.meta.protected) { setErr("That secret word does not open this gift. Check it against the card and try again. Capital letters and spaces matter."); setNeedsPass(true); return; }
        setErr("This link does not match the gift. It was probably cut short.");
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
  const countries = useMemo(() => (COUNTRIES.some((c) => c.code === country) ? COUNTRIES : [{ code: country, name: countryName(country) }, ...COUNTRIES]), [country]);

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

  const toStage = () => {
    try { stageRef.current?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); } catch {}
  };

  /** Keep the gift: move it into the chosen wallet (signed in with Google or email, or made on this device). */
  const keepWith = useCallback(
    (w: GiftWallet | null) => {
      setErr(null);
      setWallet(w);
      setKeepPending(false);
      const done = w ? runClaim(w.publicKey, "open") : Promise.resolve(null);
      done
        .then((sig) => {
          if (sig) {
            setProof(sig);
            setState("opened");
            saveGift({ gift: v.address, link: location.pathname, to: note?.to ?? "", basket: v.basket.id, usd: v.meta.usdAtGift, at: Date.now(), kind: v.meta.kind, role: "received" });
          }
        })
        .catch((e: Error) => setErr(e.message));
    },
    [runClaim, v, note?.to],
  );

  // Open with a wallet that is already chosen: the pass plays its opening while the claim runs in the background.
  const openWith = useCallback(
    (w: GiftWallet | null) => {
      toStage();
      setPhase("opening");
      keepWith(w);
    },
    [keepWith],
  );

  /** The main button. With sign-in on and no wallet yet, show the value first and ask how to keep it afterwards. */
  const openGift = () => {
    setErr(null);
    if (v.sample) { toStage(); setKeepPending(true); setPhase("opening"); return; }
    if (rw.wallet) return openWith(rw.wallet);
    if (state === "accepted" || !rw.privyEnabled) {
      try { openWith(rw.useDeviceWallet()); } catch (e) { setErr((e as Error).message); }
      return;
    }
    toStage();
    setKeepPending(true);
    setPhase("opening");
  };
  // A sign-in that finishes while the value is already showing keeps the gift in that wallet.
  useEffect(() => {
    if (keepPending && rw.wallet && !wallet && phase !== "closed") keepWith(rw.wallet);
  }, [keepPending, rw.wallet, wallet, phase, keepWith]);
  // The sign-in code is large: start fetching it as the "Keep it" card scrolls into view, so a tap finds it ready.
  useEffect(() => {
    if (!keepPending || phase === "closed") return;
    const el = keepRef.current;
    if (!el || typeof IntersectionObserver === "undefined") { warm(false); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { warm(false); io.disconnect(); } });
    io.observe(el);
    return () => io.disconnect();
  }, [keepPending, phase, warm]);
  const openOther = async (kind: "phantom" | "address") => {
    setErr(null);
    try {
      setBusy(kind === "phantom" ? "Connecting to Phantom…" : "Checking the address…");
      const w = kind === "phantom" ? await phantomWallet() : rw.useAddress(addr);
      setBusy(null);
      if (phase === "closed") openWith(w); else keepWith(w);
    } catch (e) { setBusy(null); setErr((e as Error).message); }
  };

  const retry = async () => {
    const w = wallet ?? rw.wallet;
    if (!w) return;
    setErr(null);
    setBusy("Trying again…");
    try {
      const sig = await runClaim(w.publicKey, "open");
      if (sig) { setProof(sig); setState("opened"); }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const accept = async () => {
    setErr(null);
    setBusy("Reserving the gift for you…");
    try {
      const w = rw.wallet ?? rw.useDeviceWallet();
      setWallet(w);
      const sig = await runClaim(w.publicKey, "accept");
      if (sig) { setProof(sig); setState("accepted"); }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const rwMine = rw.wallet && (v.state !== "opened" || !v.meta.openedBy || rw.wallet.publicKey.toBase58() === v.meta.openedBy || state === "opened" && !!wallet) ? rw.wallet : null;
  const mine = wallet ?? owner ?? rwMine;
  const fiat = v.fiat;
  const cur = fiatName(fiat);
  const to = note?.to || "you";
  const from = note?.from;
  const sealedUntil = v.account?.unlockTs ? v.account.unlockTs : v.meta.unlockTs;
  const sealedLeft = sealedUntil * 1000 - now;
  const noKey = !v.sample && keyChecked && !key && !needsPass && !seed && (state === "ready" || state === "sealed" || state === "accepted");
  const since = fmtDate(v.meta.createdTs);
  const issuerName = realToken?.issuer ?? null;
  const openedNow = phase === "opened";
  const dead = state === "cancelled" || state === "emptied" || state === "paused" || state === "gone";
  const ptsT = useMemo(() => v.ribbon.points.map((q) => q[0]), [v.ribbon.points]);
  const ptsV = useMemo(() => v.ribbon.points.map((q) => q[1]), [v.ribbon.points]);

  // A link with no key, or a cut-short one, is recoverable: say how, do not strand them.
  if (noKey || (err && !key && seed && !needsPass && state !== "opened")) {
    return (
      <ResendHelp
        title="This link is missing a piece"
        reason={noKey ? "Your link found the right gift, but the secret part at the end (after the # sign) did not come with it. Some chat apps cut that part off." : err ?? undefined}
      />
    );
  }

  // The gift is gold and the recipient lives where tokenised stocks are not offered: say why, in one line.
  const stockBarred = v.basket.family === "gold" && !v.sample && !!v.meta.recipientCountry && !basketFor(BASKETS.find((x) => x.id === "sp500")!, v.meta.recipientCountry, countryName(v.meta.recipientCountry)).ok;
  const heading = from ? `${from} sent you a gift` : "A gift for you";
  const sub = v.sample ? "For your first year together. Sealed a year ago, from Dubai." : `${v.meta.occasion ? occasionGift(v.meta.occasion) : "A gift"} for ${to}. Given on ${since}.`;
  const firstV = ptsV[0] || 1;
  const lastV = ptsV[ptsV.length - 1] || 1;
  const stageGiven = v.valueNow != null ? (v.valueNow * firstV) / lastV : 0;
  const unlockable = !(state === "cancelled" || state === "gone");
  const showNote = !!(from || note?.message) && state !== "cancelled";
  const revealed = phase === "opening" || phase === "opened";
  const keepOpen = revealed && keepPending && (v.sample ? !sandbox : !proof && !wallet && !rw.wallet && rw.privyEnabled && state !== "opened");
  const vaultHref = links.vault ?? links.program;

  const si = rw.signingIn;
  const warmIntent = { onPointerEnter: () => rw.warm(true), onFocus: () => rw.warm(true), onTouchStart: () => rw.warm(true) };
  const sample = (label: string) => { setSandbox(label); setKeepPending(false); };
  const sandboxCard = keepOpen && v.sample ? (
    <div className="fl-card" ref={keepRef} aria-live="polite">
      <span className="badge fl-sample-tag">Sample: no sign-in happens</span>
      <h2 ref={signRef} tabIndex={-1} style={{ fontSize: 20 }}>Sign in to keep your gift</h2>
      <p className="muted">This is what a person sees after the reveal. Try any choice: nothing is sent to Google, Privy or anyone else, and no wallet is made.</p>
      <button className="btn btn-primary btn-block" onClick={() => sample("Google")}>Continue with Google</button>
      <button className="btn btn-quiet btn-block" onClick={() => sample("email")}>Continue with email</button>
      <button className="btn btn-quiet btn-block" onClick={() => sample("this phone")}>Keep it on this phone</button>
      <span className="small muted">On a real gift, Google and email let you find it again from any phone; &quot;this phone&quot; keeps it in this browser and gives you a recovery file.</span>
    </div>
  ) : null;
  const keepCard = sandboxCard ?? (keepOpen ? (
    <div className="fl-card fl-keep" ref={keepRef} aria-live="polite">
      <h2 ref={signRef} tabIndex={-1} style={{ fontSize: 20 }}>Keep it</h2>
      <p className="muted">That is what your gift is worth. It is not yours yet: sign in so you can come back from any phone, or keep it on this phone only.</p>
      <button className="btn btn-primary btn-block" onClick={rw.signInWithGoogle} disabled={!!si} aria-busy={si === "google"} {...warmIntent}>
        {si === "google" ? <><span className="fl-spin" aria-hidden="true" />Opening Google…</> : "Continue with Google"}
      </button>
      <button className="btn btn-quiet btn-block" onClick={rw.signInWithEmail} disabled={!!si} aria-busy={si === "email"} {...warmIntent}>
        {si === "email" ? <><span className="fl-spin" aria-hidden="true" />Opening sign-in…</> : "Continue with email"}
      </button>
      <span className="small muted" role="status">{si ? "One moment, this can take a few seconds the first time." : "Google or email: you find it again from any phone."}</span>
      <button className="btn btn-quiet btn-block" onClick={() => keepWith(rw.useDeviceWallet())} disabled={!!si}>Keep it on this phone</button>
      <span className="small muted">It then lives only in this browser. Save the recovery file to get back in.</span>
      <Details title="Other ways to receive it">
        {phantom && <button className="btn btn-quiet" onClick={() => openOther("phantom")} disabled={!!busy}>Receive it in Phantom</button>}
        <div className="field">
          <label htmlFor="addr">Paste a Solana wallet address</label>
          <input id="addr" className="input" value={addr} onChange={(e) => setAddr(e.target.value)} autoComplete="off" placeholder="For experienced users" />
          <button className="btn btn-quiet" onClick={() => openOther("address")} disabled={!addr.trim() || !!busy}>Send the gift to that address</button>
          <span className="hint">The gift goes to the address as it is. Check it carefully: a wrong address cannot be undone.</span>
        </div>
      </Details>
    </div>
  ) : null);

  return (
    <section className="fl-page">
      <div className="wrap">
        <div className="fl-gift">
          <div className="fl-gift-head">
            {v.sample && <span className="badge fl-sample-tag">Practice sample, live numbers</span>}
            <div className="fl-head">
              <h1 ref={h1Ref} tabIndex={-1}>{state === "cancelled" ? `${from ?? "The sender"} took this gift back` : heading}</h1>
              {state !== "cancelled" && <p className="sub">{sub}</p>}
            </div>
            <CapabilityBanner />
            {stockBarred && <p className="fl-note"><span><strong>Sent as gold.</strong> Tokenised stocks aren&apos;t offered where you live, so a stock gift to {countryName(v.meta.recipientCountry)} is sent as gold instead.</span></p>}
          </div>

          <div className="fl-gift-a">
            <CurrencyChips value={fiat} />
            {unlockable && (
              <div ref={stageRef} className="fl-stage-wrap">
                <GiftStage
                  asset={assetForBasket(v.basket.id)}
                  values={ptsV.length > 1 ? ptsV : [1, 1]}
                  times={ptsT}
                  fiat={fiat}
                  given={stageGiven}
                  amountText={formatFiat(v.valueNow, fiat)}
                  chip={v.justGiven ? "Just given" : v.pctSinceFiat != null ? formatPct(v.pctSinceFiat) : undefined}
                  name={cap(v.basket.short.replace(/^the /i, ""))}
                  forLine={`For ${to}${from ? `, from ${from}` : ""}`}
                  big
                  phase={phase}
                  from={from}
                  tied={!dead}
                  sealedNote={state === "sealed" || state === "accepted" ? ["Opens", new Date(sealedUntil * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })] : [`From ${from ?? "a friend"}`]}
                  pill={state === "paused" || state === "emptied" ? "Unavailable" : v.sample ? undefined : state === "opened" ? (mine ? "Yours" : "Opened") : "Revealed"}
                  onOpened={() => setPhase("opened")}
                  label={phase === "closed" ? `A sealed gift for ${to}${from ? ` from ${from}` : ""}. It will open to show its value in ${cur}.` : undefined}
                />
              </div>
            )}
            {showNote && (
              <div className="fl-sender">
                <span className="av" aria-hidden="true">{(from ?? "?").trim().charAt(0).toUpperCase()}</span>
                <span className="who">{from ?? "Someone who cares"}</span>
                <span className="what">{note?.message ? "sent you a note with it" : "sent you this gift"}</span>
                {note?.message && <blockquote>{note.message}</blockquote>}
              </div>
            )}
            {vaultHref && unlockable && <a className="fl-vault" href={vaultHref} target="_blank" rel="noreferrer">{v.sample ? "The gift program on Solana. Verify it" : "Held in a locked vault on Solana. Verify it"}</a>}
          </div>

          <div className="fl-gift-b">
            {/* BEFORE OPENING */}
            {phase === "closed" && (
              <div className="stack" style={{ gap: 14 }} aria-live="polite">
                {needsPass && (
                  <form className="fl-card" onSubmit={(e) => { e.preventDefault(); setErr(null); setPass(passDraft); }}>
                    <div className="field">
                      <label htmlFor="pass"><strong>This gift has a secret word.</strong> {from ?? "The sender"} should have written it inside the card or told you. Type it exactly.</label>
                      <input id="pass" className="input" autoComplete="off" autoCapitalize="none" value={passDraft} onChange={(e) => setPassDraft(e.target.value)} />
                    </div>
                    <button className="btn btn-primary btn-block" type="submit" disabled={!passDraft.trim()}>Unlock the gift</button>
                    <span className="small fl-faint">{PLAIN.passphrase.split(". ")[0]}. Not sure what it is? Ask {from ?? "the sender"}.</span>
                  </form>
                )}
                {err && needsPass && <div className="fl-error" role="alert"><p>{err}</p></div>}

                {state === "ready" && (key || v.sample) && (
                  <>
                    <button className="btn btn-primary btn-lg btn-block" onClick={openGift} disabled={!!busy || !hydrated}>
                      {busy ?? "Open your gift"}
                    </button>
                    {!v.sample && (
                      <div className="stack" style={{ gap: 6 }}>
                        <p className="small muted" style={{ textAlign: "center" }}>
                          Checking this gift for {countryName(country)}.{" "}
                          <button className="link-btn" onClick={() => setShowCountry((s) => !s)} aria-expanded={showCountry}>Change</button>
                        </p>
                        {showCountry && (
                          <div className="field">
                            <label htmlFor="country">Which country do you live in?</label>
                            <select id="country" className="select" value={country} onChange={(e) => setCountry(e.target.value)}>
                              {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                            </select>
                            <span className="hint">We use it only to check which gifts you can hold where you live.</span>
                          </div>
                        )}
                        {!swap.ok && <span className="hint">{swap.reason} In the practice version you get the original gift; in the real one it becomes gold in the same step.</span>}
                      </div>
                    )}
                    <p className="small muted" style={{ textAlign: "center" }}>{v.sample ? "Tap to open it." : "You see what it is worth first. Then you choose how to keep it."}</p>
                  </>
                )}

                {state === "sealed" && (
                  <div className="fl-card fl-status">
                    <h2 style={{ fontSize: 20 }}>Locked until {fmtDate(sealedUntil)} (UTC)</h2>
                    <p className="fl-count">{countdown(sealedLeft)}</p>
                    <p className="muted small">{from ?? "The sender"} chose this date. It cannot be opened early. Come back on the day with the same link.</p>
                    {key && (
                      <>
                        <p className="muted small">If you reserve it now, it is tied to you: nobody else can open it, even with this link. It opens on the day.</p>
                        <button className="btn btn-primary btn-block" onClick={accept} disabled={!!busy}>{busy ?? "Reserve it for me"}</button>
                      </>
                    )}
                  </div>
                )}

                {state === "accepted" && (
                  <div className="fl-card fl-status">
                    <h2 style={{ fontSize: 20 }}>Reserved for you</h2>
                    <p className="muted">{v.account?.recipient ? `Wallet ${short(v.account.recipient)} holds the claim. ` : ""}Nobody else can open it now.</p>
                    {sealedLeft > 0 ? (
                      <p className="muted">It opens on {fmtDate(sealedUntil)} (UTC), in {countdown(sealedLeft)}.</p>
                    ) : (
                      <button className="btn btn-primary btn-lg btn-block" onClick={openGift} disabled={!!busy}>Open your gift</button>
                    )}
                    {proof && <a className="small" href={explorerTx(proof)} target="_blank" rel="noreferrer">See the reservation on Solana</a>}
                  </div>
                )}

                {state === "cancelled" && <StatusNote title="Nothing to open here" text="The gift went back to the sender before it was opened. If you think that is a mistake, ask them to send it again. A new gift has a new link." />}
                {state === "paused" && <StatusNote title="The company behind this token has paused it" text="Its issuer has paused transfers, so the gift cannot move right now. It is still in its vault, and nothing is lost. Try again later; pauses are usually short." />}
                {state === "emptied" && <StatusNote title="The company behind this token took it back" text="The issuer used its power to move or burn this token, so the vault is empty. This is the risk of any token that follows a real asset, and it is why we say it up front. The vault's history on the explorer shows the transaction." details={v.address} />}
                {state === "gone" && (
                  <StatusNote
                    title={openedHere ? "You already opened this gift" : "This gift has already been opened"}
                    text={openedHere ? "It is in the wallet this phone made for you. Find it under My gifts." : `Someone opened it with this link. If that was not you, tell ${from ?? "the sender"}. They can see which wallet opened it.`}
                    link={openedHere ? { href: "/me", label: "Go to My gifts" } : undefined}
                  />
                )}
                {err && !needsPass && <div className="fl-error" role="alert"><p>{err}</p></div>}
              </div>
            )}

            {/* The opened page is laid out as soon as the pass starts to open and fades in, so nothing jumps when it appears. */}
            {revealed && (
              <>
                {phase === "opening" && err && (
                  <div className="stack" style={{ gap: 12 }}>
                    <div className="fl-error" role="alert"><p>{err} Your gift is still safe in its vault.</p></div>
                    <button className="btn btn-primary btn-block" onClick={retry} disabled={!!busy}>{busy ?? "Try again"}</button>
                  </div>
                )}
                <Opened v={v} proof={proof} wallet={mine} err={phase === "opened" ? err : null} retry={retry} busy={busy} rw={rw} since={since} from={from ?? null} quote={quote} country={country} realToken={realToken} ready={openedNow} keepSlot={keepCard} sandbox={sandbox} values={ptsV} note={note?.message ?? null} />
              </>
            )}

            {!revealed && !dead && (
              <Details title="What is this token?">
                <p>{v.basket.what}</p>
                <p className="attr">As of {asOf(v.fetchedAt) ?? "now"}. <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a></p>
              </Details>
            )}

            <SafeBlock open={openedNow} v={v} sealedUntil={sealedUntil} realToken={realToken} verdict={verdict} issuer={issuerName}>
              {openedNow && (
                <dl className="fl-kv wide">
                  {mine && <><dt>Your wallet</dt><dd><a href={explorerAddr(mine!.publicKey.toBase58())} target="_blank" rel="noreferrer">{mine!.publicKey.toBase58()}</a> ({mine!.label})</dd></>}
                  {links.vault && <><dt>The gift&apos;s vault</dt><dd><a href={links.vault} target="_blank" rel="noreferrer">{v.address}</a></dd></>}
                  {links.create && <><dt>Wrapped</dt><dd><a href={links.create} target="_blank" rel="noreferrer">Transaction</a></dd></>}
                  <dt>Amount held</dt><dd>{formatTokenAmount(v.tokenUi)} {v.meta.cluster === "devnet" && !v.sample ? `practice ${v.meta.symbol}` : v.meta.symbol}{v.basket.family === "gold" ? ` (${(v.tokenUi * OUNCE_GRAMS).toFixed(2)} g)` : ""}</dd>
                  <dt>Why this token</dt>
                  <dd>{v.meta.receiptHash ? <Link href={`/r/${v.meta.receiptHash}`}>See the receipt</Link> : "The sample uses today's best pick for the S&P 500."}</dd>
                </dl>
              )}
            </SafeBlock>
            {!v.sample && <VerifyOnChain address={v.address} receiptHash={v.meta.receiptHash || undefined} />}
          </div>
          {revealed && (
            <div className={`fl-gift-c fl-reveal${openedNow ? " in" : ""}`} inert={!openedNow || undefined}>
              <OpenedAside v={v} homes={homes} quote={quote} realToken={realToken} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function SafeBlock({ open: after, v, sealedUntil, realToken, verdict, issuer, children }: { open: boolean; v: GiftView; sealedUntil: number; realToken: Props["realToken"]; verdict: Props["verdict"]; issuer: string | null; children?: React.ReactNode }) {
  const practice = v.token.kind === "practice" ? { symbol: v.token.symbol } : null;
  const honest = (issuer ? PLAIN.issuer(issuer) : PLAIN.issuerGeneric).replace(/^One honest limit\. /, "");
  const items: [string, string, boolean][] = [
    ["Where it waits", `In a locked box that belongs only to this gift. Only the key in your link can open it${sealedUntil ? `, and only after ${fmtDate(sealedUntil)}` : ""}.`, false],
    ["What you need", "Nothing. No app, no seed phrase, no fees: Keepsake pays the network cost to open it.", false],
    ["What it is", practice ? `Practice token ${practice.symbol}, standing in for ${v.token.standsInFor ?? realToken?.symbol ?? "the real token"}. It follows the real price but cannot be sold.${realToken ? ` The real version holds ${realToken.symbol}, made by ${realToken.issuer}.` : ""}` : realToken ? `A digital version of ${v.basket.short}, made by ${realToken.issuer}. It follows the real price but is not the asset itself.` : v.basket.what, false],
    ["Is it the real thing?", practice ? `No, and it says so: this is a practice token (${practice.symbol}) on Solana devnet with no market value. It stands in for the real ${v.token.standsInFor ?? realToken?.symbol ?? "token"}, which is what the price and the safety check below describe.${verdict ? " " + verdict.headline + "." : ""}` : verdict ? verdict.headline : "We check the token against its issuer's own published list before a gift can be sent.", false],
    ["One honest limit", honest, after],
  ];
  return (
    <div className="fl-card">
      <h2 style={{ fontSize: 22 }}>Is this safe?</h2>
      {v.meta.cluster === "devnet" && !v.sample && <p className="fl-note"><span>{PRACTICE_LINE}</span></p>}
      <div className="fl-fold-list">
        {items.map(([t, body, open]) => (
          <details key={t} open={open}>
            <summary>{t}</summary>
            <p>{body}</p>
          </details>
        ))}
      </div>
      <Details>
        {realToken && (
          <dl className="fl-kv wide">
            <dt>Token</dt><dd>{realToken.name} ({realToken.symbol})</dd>
            <dt>Made by</dt><dd>{realToken.issuer}</dd>
            <dt>Token address</dt><dd>{realToken.mint}</dd>
          </dl>
        )}
        {verdict?.detail?.map((d, i) => <p key={i} className="small muted">{d}</p>)}
        {children}
        <p className="small muted">A practice gift uses a practice token that behaves like the real one, with the same issuer powers, priced off the live price.</p>
      </Details>
      <p><Link className="tap-link" href="/safety">Read the safety notes</Link></p>
    </div>
  );
}

function Opened({ v, proof, wallet, err, retry, busy, rw, since, from, quote, country, realToken, ready, keepSlot, sandbox, values, note }: { sandbox: string | null; v: GiftView; proof: string | null; wallet: GiftWallet | null; err: string | null; retry: () => void; busy: string | null; rw: RW; since: string; from: string | null; quote: ReturnType<typeof useGiftQuote>; country: string; realToken: Props["realToken"]; ready: boolean; keepSlot: React.ReactNode; values: number[]; note: string | null }) {
  const fiat = v.fiat;
  const w = fiatWord(fiatName(fiat));
  const pending = !v.sample && !proof && !err && !keepSlot;
  const hRef = useRef<HTMLHeadingElement>(null);
  const resRef = useRef<HTMLParagraphElement>(null);
  const wasKeeping = useRef(false);
  if (keepSlot) wasKeeping.current = true;
  useEffect(() => { if (ready) hRef.current?.focus({ preventScroll: true }); }, [ready]);
  // After "Keep it": the button that had focus is gone, so focus lands on the result.
  useEffect(() => { if (proof && wasKeeping.current) resRef.current?.focus({ preventScroll: true }); }, [proof]);
  useEffect(() => { quote.load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  // A gift opened a year ago says nothing new in a separate "last year" line: the hero already covers that span.
  const yearLine = v.ageHours < 24 * 300 ? v.gap?.sentence ?? null : null;
  return (
    <div className={`stack fl-reveal${ready ? " in" : ""}`} style={{ gap: 16 }} inert={!ready || undefined} aria-busy={!ready}>
      <h2 ref={hRef} tabIndex={-1} className="fl-vh">{proof || v.sample ? "Your gift is open" : "Your gift is revealed"}</h2>
      <GrowthInsight converted={v.converted?.copy ?? null} fiat={fiat} value={v.valueNow} given={v.valueAtGift} pctFiat={v.pctSinceFiat} pctUsd={v.pctSinceUsd} since={since} justGiven={v.justGiven} sender={from} basketName={v.basket.short} yearSentence={yearLine} />
      {v.token.kind !== "real" && <p className="small muted"><strong>Practice {v.token.symbol}</strong>{v.token.standsInFor ? `, standing in for ${v.token.standsInFor}` : ""}. It follows the real price but cannot be sold.{v.token.practiceMint ? <> Mint <a href={explorerAddr(v.token.practiceMint)} target="_blank" rel="noreferrer">{short(v.token.practiceMint)}</a>.</> : null}</p>}
      <p className="attr">Prices and history: <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a>. Touch the line on the pass to read any day.</p>

      {keepSlot}
      {v.sample && sandbox && <p className="fl-note" role="status"><span><strong>Sample: no sign-in happened.</strong> You chose &quot;{sandbox}&quot;. On a real gift this is where it moves into your wallet and you see the transaction.</span></p>}
      <div className="stack fl-result" style={wasKeeping.current && !err ? { gap: 16, minHeight: wallet && wallet.kind === "device" ? 230 : 96 } : { gap: 16 }}>
      {pending && <p className="muted" role="status">Moving it into your wallet…</p>}
      {err && !v.sample && (
        <div className="stack">
          <div className="fl-error" role="alert"><p>{err} Your gift is still safe in its vault.</p></div>
          <button className="btn btn-primary" onClick={retry} disabled={!!busy}>{busy ?? "Try again"}</button>
        </div>
      )}
      {proof && (
        <p className="fl-note" ref={resRef} tabIndex={-1} style={{ outline: "none" }}><span>
          {wallet ? <><strong>{wallet.kind === "device" ? `In your wallet on this phone (${short(wallet.publicKey)}).` : `Kept in a wallet (${short(wallet.publicKey)}).`}</strong> </> : <><strong>This gift has been opened.</strong> </>}
          <a href={explorerTx(proof)} target="_blank" rel="noreferrer">See the transaction</a>
        </span></p>
      )}

      {!v.sample && wallet && <RecoveryCard rw={rw} kind={wallet.kind} />}
      </div>

      <div className="fl-card">
        <h2 style={{ fontSize: 20 }}>What you can do with it</h2>
        <ul className="fl-list">
          <li><strong>Keep it</strong><span>It stays in your wallet. Come back to this page any time to see what it is worth in {w.many}.</span></li>
          <li><strong>Turn it into money</strong>
            <CashOut q={quote.q} state={quote.state} load={quote.load} usdNow={v.usdNow} valueNow={v.valueNow} fiat={fiat} country={country} tokenLabel={realToken ? realToken.symbol : v.basket.short} />
          </li>
          <li><strong>Share it</strong>
            <span>Save the pass as a picture to post or send. It carries the price line and the data credit.</span>
            <SavePicture asset={assetForBasket(v.basket.id)} title={cap(v.basket.short.replace(/^the /i, ""))} forLine={`For ${v.meta.occasion === "sample" || v.sample ? "Meera" : "you"}${from ? `, from ${from}` : ""}`} amount={formatFiat(v.valueNow, fiat)} change={v.justGiven ? "Just given" : v.pctSinceFiat != null ? formatPct(v.pctSinceFiat) : ""} values={values} note={note} practice={v.meta.cluster === "devnet"} />
          </li>
        </ul>
      </div>
    </div>
  );
}

function OpenedAside({ v, homes, quote, realToken }: { v: GiftView; homes: Props["homes"]; quote: ReturnType<typeof useGiftQuote>; realToken: Props["realToken"] }) {
  const held = quote.q?.heldBy;
  return (
    <div className="fl-row2">
      <div className="fl-card">
        <h3>{v.basket.short.charAt(0).toUpperCase() + v.basket.short.slice(1)}, the last two weeks</h3>
        <HistoryChart cg={v.meta.mirrors} fiat={v.fiat} name={v.basket.short} />
        <p className="small muted">The price of one whole {v.basket.family === "gold" ? "ounce" : v.basket.family === "stock" ? "share" : "coin"}, not of your gift.</p>
        {held?.count != null && held.count > 0 && <p className="fl-held">{v.token.kind === "practice" && v.token.standsInFor ? `The real ${v.token.standsInFor} is held by` : "Held by"} <b>{held.count.toLocaleString("en")}</b> {held.count === 1 ? "person" : "people"} on Solana{v.token.kind !== "practice" && realToken ? ` (${realToken.symbol})` : ""}.</p>}
      </div>
      <FourHomes homes={homes} current={v.fiat} />
    </div>
  );
}

function RecoveryCard({ rw, kind }: { rw: RW; kind: GiftWallet["kind"] }) {
  const [saved, setSaved] = useState(false);
  if (kind === "phantom" || kind === "address") return null;
  return (
    <div className="fl-card">
      <h3>Keep your way back in</h3>
      {kind === "privy" ? (
        <p className="muted small">Your gift is tied to your sign-in. Use the same Google account or email on any phone to find it again.</p>
      ) : (
        <>
          <p className="muted small">Your gift is held in a wallet kept in this browser. If you clear your browser data or change phone, you lose the way in. Save the recovery file now, in a private place such as a password manager.</p>
          <button className="btn btn-quiet" onClick={() => setSaved(rw.downloadRecovery())}>{saved ? "Saved. Download again" : "Download recovery file"}</button>
        </>
      )}
    </div>
  );
}

function StatusNote({ title, text, link, details }: { title: string; text: string; link?: { href: string; label: string }; details?: string }) {
  return (
    <div className="fl-card fl-status">
      <h2 style={{ fontSize: 20 }}>{title}</h2>
      <p className="muted">{text}</p>
      {link && <Link className="btn btn-primary" href={link.href}>{link.label}</Link>}
      {details && <a className="small" href={explorerAddr(details)} target="_blank" rel="noreferrer">See the vault on Solana</a>}
    </div>
  );
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function countdown(ms: number) {
  if (ms <= 0) return "today";
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return d > 0 ? `${d} ${d === 1 ? "day" : "days"} ${h} h` : `${h} h ${m} min`;
}
