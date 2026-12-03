"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Keypair, PublicKey } from "@solana/web3.js";
import Pass, { assetForBasket } from "@/components/Pass";
import type { GiftView } from "@/lib/gifts";
import { formatFiat, formatPct, fiatName, COUNTRIES, countryName } from "@/lib/fiat";
import { formatTokenAmount, OUNCE_GRAMS } from "@/lib/amount";
import { claimKeypair, fragmentToSeed, protectSeed } from "@/lib/crypto/claim-key";
import { openNote } from "@/lib/crypto/seal";
import { phantomWallet, hasPhantom, short, type GiftWallet } from "@/lib/wallet";
import { RecipientWalletProvider, useRecipientWallet } from "@/lib/wallet/recipient";
import { claimWithKey, post, saveGift, savedGifts } from "@/lib/client";
import { basketFor } from "@/lib/eligibility";
import { BASKETS } from "@/lib/catalogue";
import { asOf } from "@/components/Attr";
import { fmtDate, occasionGift, PLAIN, PRACTICE_LINE } from "@/components/flows/copy";
import GrowthInsight, { FourHomes } from "@/components/flows/GrowthInsight";
import CurrencyChips from "@/components/flows/CurrencyChips";
import Details from "@/components/flows/Details";
import IssuerNote from "@/components/flows/IssuerNote";
import ResendHelp from "@/components/flows/ResendHelp";
import CapabilityBanner from "@/components/flows/CapabilityBanner";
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

const SAMPLE_NOTE: Note = { to: "you", from: "Keepsake", message: "This is a sample. Open it to see what someone you give to will see. Every number here is live.", occasion: "sample" };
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
  const [signIn, setSignIn] = useState(false);
  const [keyChecked, setKeyChecked] = useState(false);
  const [openedHere, setOpenedHere] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Read the key from the #fragment, then drop it from the address bar. It also waits in this tab's
  // session storage, so a reload (or a chat app's in-app browser reloading the page) does not lose it.
  useEffect(() => {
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
    try { setOpenedHere(savedGifts().some((g) => g.gift === v.address && g.role === "received")); } catch {}
  }, [v.sample, v.address]);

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

  // Open with a wallet that is already chosen (signed in with Google or email, or made on this device).
  // The pass plays its opening while the claim runs in the background.
  const openWith = useCallback(
    (w: GiftWallet | null) => {
      setErr(null);
      setSignIn(false);
      setWallet(w);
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
      setPhase("opening");
    },
    [runClaim, v, note?.to],
  );

  /** The main button: sign in first if that is switched on, otherwise keep a wallet on this device. */
  const openGift = () => {
    setErr(null);
    if (v.sample) return openWith(null);
    if (rw.wallet) return openWith(rw.wallet);
    if (rw.privyEnabled) { setSignIn(true); return; }
    try { openWith(rw.useDeviceWallet()); } catch (e) { setErr((e as Error).message); }
  };
  const openOther = async (kind: "phantom" | "address") => {
    setErr(null);
    try {
      setBusy(kind === "phantom" ? "Connecting to Phantom…" : "Checking the address…");
      const w = kind === "phantom" ? await phantomWallet() : rw.useAddress(addr);
      setBusy(null);
      openWith(w);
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
  const sub = `${v.meta.occasion ? occasionGift(v.meta.occasion) : "A gift"} for ${to}. Given on ${since}.`;

  return (
    <section className="fl-page">
      <div className="col">
        <div className="fl-narrow" style={{ maxWidth: 560 }}>
          {v.sample && <p className="fl-note"><span><strong>Sample gift.</strong> Nothing is sent and no wallet is made. The numbers are live.</span></p>}
          <div className="fl-head">
            <h1 style={{ fontSize: "clamp(28px, 7vw, 40px)" }}>{state === "cancelled" ? `${from ?? "The sender"} took this gift back` : heading}</h1>
            {state !== "cancelled" && <p className="sub">{sub}</p>}
          </div>
          <CapabilityBanner />
          {stockBarred && <p className="fl-note"><span><strong>Sent as gold.</strong> Tokenised stocks aren&apos;t offered where you live, so a stock gift to {countryName(v.meta.recipientCountry)} is sent as gold instead.</span></p>}
          <CurrencyChips value={fiat} />

          {!(state === "cancelled" || state === "gone") && (
            <Pass
              asset={assetForBasket(v.basket.id)}
              values={ptsV.length > 1 ? ptsV : [1, 1]}
              times={ptsT}
              fiat={fiat}
              given={v.valueAtGift ?? v.valueNow ?? 0}
              amountText={formatFiat(v.valueNow, fiat)}
              chip={v.pctSinceFiat != null ? formatPct(v.pctSinceFiat) : undefined}
              name={v.basket.short}
              forLine={`For ${to}${from ? `, from ${from}` : ""}`}
              state={phase === "closed" ? "sealed" : "opened"}
              sealedNote={state === "sealed" || state === "accepted" ? ["Opens", new Date(sealedUntil * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })] : ["Ready to", "open"]}
              pill={state === "paused" || state === "emptied" ? "Unavailable" : undefined}
              onOpened={() => setPhase("opened")}
              className=""
              label={phase === "closed" ? `A sealed gift for ${to}. It will open to show its value in ${cur}.` : undefined}
            />
          )}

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
                  {!v.sample && (
                    <div className="field">
                      <label htmlFor="country">Which country do you live in?</label>
                      <select id="country" className="select" value={country} onChange={(e) => setCountry(e.target.value)}>
                        {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                      </select>
                      {!swap.ok && <span className="hint">{swap.reason} In the practice version you get the original gift; in the real one it becomes gold in the same step.</span>}
                    </div>
                  )}
                  {!signIn ? (
                    <button className="btn btn-primary btn-lg btn-block" onClick={openGift} disabled={!!busy || (rw.privyEnabled && !rw.ready)}>
                      {busy ?? "Open your gift"}
                    </button>
                  ) : (
                    <div className="fl-card">
                      <h3>Sign in so the gift is yours</h3>
                      <p className="muted small">You use the same sign-in whenever you come back. No app and no seed phrase.</p>
                      <button className="btn btn-primary btn-block" onClick={rw.signInWithGoogle}>Continue with Google</button>
                      <button className="btn btn-quiet btn-block" onClick={rw.signInWithEmail}>Continue with email</button>
                      <button className="link-btn" onClick={() => openWith(rw.useDeviceWallet())}>Skip sign-in and keep it on this phone</button>
                    </div>
                  )}
                  <p className="small muted" style={{ textAlign: "center", justifySelf: "center" }}>
                    {v.sample
                      ? "Tap to open it."
                      : rw.privyEnabled
                        ? "No app and no seed phrase. You sign in with Google or your email."
                        : "No app and no seed phrase. We keep your gift in a wallet on this phone. Signing in with Google or email is not switched on yet."}
                  </p>
                  <IssuerNote issuer={issuerName} />
                  {!v.sample && (
                    <Details title="Other ways to receive it">
                      {phantom && <button className="btn btn-quiet" onClick={() => openOther("phantom")} disabled={!!busy}>Receive it in Phantom</button>}
                      <div className="field">
                        <label htmlFor="addr">Paste a Solana wallet address</label>
                        <input id="addr" className="input" value={addr} onChange={(e) => setAddr(e.target.value)} autoComplete="off" placeholder="For experienced users" />
                        <button className="btn btn-quiet" onClick={() => openOther("address")} disabled={!addr.trim() || !!busy}>Send the gift to that address</button>
                        <span className="hint">The gift goes to the address as it is. Check it carefully: a wrong address cannot be undone.</span>
                      </div>
                    </Details>
                  )}
                </>
              )}

              {state === "sealed" && (
                <div className="fl-card fl-status">
                  <h3>Locked until {fmtDate(sealedUntil)} (UTC)</h3>
                  <p className="fl-count">{countdown(sealedLeft)}</p>
                  <p className="muted small">{from ?? "The sender"} chose this date. Nobody can open it early, not even them. Come back on the day with the same link.</p>
                  {key && (
                    <>
                      <p className="muted small">If you reserve it now, it is tied to you: nobody else can open it, even with this link. It opens on the day.</p>
                      <button className="btn btn-primary btn-block" onClick={accept} disabled={!!busy}>{busy ?? "Reserve it for me"}</button>
                    </>
                  )}
                  <IssuerNote issuer={issuerName} />
                </div>
              )}

              {state === "accepted" && (
                <div className="fl-card fl-status">
                  <h3>Reserved for you</h3>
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
              {state === "emptied" && <StatusNote title="The company behind this token took it back" text="The issuer used its power to move or burn this token, so the vault is empty. This is the risk of any token that follows a real share, and it is why we say it up front. The vault's history on the explorer shows the transaction." details={v.address} />}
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

          {/* WHILE OPENING */}
          {phase === "opening" && (
            <div className="stack" style={{ gap: 12 }} aria-live="polite">
              {!err && <p className="muted" role="status" style={{ textAlign: "center", justifySelf: "center" }}>Opening your gift…</p>}
              {err && (
                <>
                  <div className="fl-error" role="alert"><p>{err} Your gift is still safe in its vault.</p></div>
                  <button className="btn btn-primary btn-block" onClick={retry} disabled={!!busy}>{busy ?? "Try again"}</button>
                </>
              )}
            </div>
          )}

          {/* OPENED */}
          {openedNow && (
            <Opened v={v} proof={proof} wallet={wallet ?? rw.wallet} links={links} note={note} err={err} retry={retry} busy={busy} rw={rw} issuer={issuerName} since={since} homes={homes} />
          )}

          {!openedNow && !dead && (
            <div className="stack" style={{ gap: 8 }}>
              <p>{v.basket.what}</p>
              <p className="attr">As of {asOf(v.fetchedAt) ?? "now"}. <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a></p>
            </div>
          )}

          <SafeBlock v={v} sealedUntil={sealedUntil} realToken={realToken} verdict={verdict} issuer={issuerName} showIssuer={!(phase === "closed" && (state === "ready" || state === "sealed"))} />
        </div>
      </div>
    </section>
  );
}

function SafeBlock({ v, sealedUntil, realToken, verdict, issuer, showIssuer }: { v: GiftView; sealedUntil: number; realToken: Props["realToken"]; verdict: Props["verdict"]; issuer: string | null; showIssuer: boolean }) {
  return (
    <div className="fl-card">
      <h2 style={{ fontSize: 22 }}>Is this safe?</h2>
      {v.meta.cluster === "devnet" && !v.sample && <p className="fl-note"><span>{PRACTICE_LINE}</span></p>}
      <ul className="fl-list">
        <li><strong>Where it waits</strong><span>In a locked box that belongs only to this gift. Only the key in your link can open it{sealedUntil ? `, and only after ${fmtDate(sealedUntil)}` : ""}.</span></li>
        <li><strong>What you need</strong><span>Nothing. No app, no seed phrase, no fees: Keepsake pays the network cost to open it.</span></li>
        <li><strong>What it is</strong><span>{realToken ? `A digital version of ${v.basket.short}, made by ${realToken.issuer}. It follows the real price but is not the share itself.` : v.basket.what}</span></li>
        <li><strong>Is it the real thing?</strong><span>{verdict ? verdict.headline : "We check the token against its issuer's own published list before a gift can be sent."}</span></li>
      </ul>
      {showIssuer && <IssuerNote issuer={issuer} />}
      <Details>
        {realToken && (
          <dl className="fl-kv wide">
            <dt>Token</dt><dd>{realToken.name} ({realToken.symbol})</dd>
            <dt>Made by</dt><dd>{realToken.issuer}</dd>
            <dt>Token address</dt><dd>{realToken.mint}</dd>
          </dl>
        )}
        {verdict?.detail?.map((d, i) => <p key={i} className="small muted">{d}</p>)}
        <p className="small muted">A practice gift uses a practice token that behaves like the real one, with the same issuer powers, priced off the live price.</p>
      </Details>
      <p><Link href="/safety">Read the safety notes</Link></p>
    </div>
  );
}

function Opened({ v, proof, wallet, links, note, err, retry, busy, rw, issuer, since, homes }: { v: GiftView; proof: string | null; wallet: GiftWallet | null; links: Props["links"]; note: Note | null; err: string | null; retry: () => void; busy: string | null; rw: RW; issuer: string | null; since: string; homes: Props["homes"] }) {
  const fiat = v.fiat;
  const cur = fiatName(fiat);
  const isGold = v.basket.family === "gold";
  const pending = !v.sample && !proof && !err;
  return (
    <div className="stack" style={{ gap: 18 }}>
      <GrowthInsight fiat={fiat} value={v.valueNow} given={v.valueAtGift} pctFiat={v.pctSinceFiat} pctUsd={v.pctSinceUsd} since={since} yearSentence={v.gap?.sentence ?? null} />
      <p className="attr">Prices and history: <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a>. Touch the line on the pass to read any day.</p>

      {pending && <p className="muted" role="status">Moving it into your wallet…</p>}
      {err && !v.sample && (
        <div className="stack">
          <div className="fl-error" role="alert"><p>{err} Your gift is still safe in its vault.</p></div>
          <button className="btn btn-primary" onClick={retry} disabled={!!busy}>{busy ?? "Try again"}</button>
        </div>
      )}
      {proof && <p className="fl-note"><span><strong>In your wallet{wallet ? ` (${short(wallet.publicKey)})` : ""}.</strong> <a href={explorerTx(proof)} target="_blank" rel="noreferrer">See the transaction</a></span></p>}

      {note?.message && (
        <blockquote className="fl-card fl-message" style={{ margin: 0 }}>
          <span>{note.message}</span>
          {note.from && <cite>{note.from}</cite>}
        </blockquote>
      )}

      {!v.sample && wallet && <RecoveryCard rw={rw} kind={wallet.kind} />}

      <FourHomes homes={homes} current={fiat} />

      {v.yearAgo && (
        <div className="fl-card">
          <h3>If it had been given a year ago</h3>
          <p className="muted">
            The same gift would be worth <strong>{formatFiat(v.yearAgo.value, fiat)}</strong> today ({formatPct(v.yearAgo.pctFiat)} in {cur}
            {v.yearAgo.pctUsd != null && fiat !== "usd" ? `, ${formatPct(v.yearAgo.pctUsd)} in dollars` : ""}).
          </p>
        </div>
      )}

      <div className="fl-card">
        <h3>What you can do with it</h3>
        <ul className="fl-list">
          <li><strong>Keep it.</strong><span>It stays in your wallet. Come back to this page any time to see what it is worth in {cur}.</span></li>
          <li><strong>Cash out: not in the practice version.</strong><span>These are practice tokens with no market, so there is nothing to sell yet. In the real version, one tap turns the gift into dollars (USDC). You then send those dollars to an exchange account of yours, which gives you a Solana deposit address, or to any wallet. The cost is shown before you confirm.</span></li>
        </ul>
      </div>

      <Details>
        <dl className="fl-kv wide">
          {wallet && <><dt>Your wallet</dt><dd><a href={explorerAddr(wallet.publicKey.toBase58())} target="_blank" rel="noreferrer">{wallet.publicKey.toBase58()}</a> ({wallet.label})</dd></>}
          {links.vault && <><dt>The gift&apos;s vault</dt><dd><a href={links.vault} target="_blank" rel="noreferrer">{v.address}</a></dd></>}
          {links.create && <><dt>Wrapped</dt><dd><a href={links.create} target="_blank" rel="noreferrer">Transaction</a></dd></>}
          <dt>Token</dt><dd>{formatTokenAmount(v.tokenUi)} {v.meta.cluster === "devnet" && !v.sample ? `practice ${v.meta.symbol}` : v.meta.symbol}{isGold ? ` (${(v.tokenUi * OUNCE_GRAMS).toFixed(2)} g)` : ""}</dd>
          <dt>Why this token</dt>
          <dd>{v.meta.receiptHash ? <Link href={`/r/${v.meta.receiptHash}`}>See the receipt</Link> : "The sample uses today's best pick for the S&P 500."}</dd>
        </dl>
      </Details>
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
      <h3>{title}</h3>
      <p className="muted">{text}</p>
      {link && <Link className="btn btn-primary" href={link.href}>{link.label}</Link>}
      {details && <a className="small" href={explorerAddr(details)} target="_blank" rel="noreferrer">See the vault on Solana</a>}
    </div>
  );
}

function countdown(ms: number) {
  if (ms <= 0) return "today";
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return d > 0 ? `${d} ${d === 1 ? "day" : "days"} ${h} h` : `${h} h ${m} min`;
}
