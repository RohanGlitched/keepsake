"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import GiftBox from "@/components/GiftBox";
import Knot from "@/components/Knot";
import { fragmentToSeed, protectSeed, seedToFragment } from "@/lib/crypto/claim-key";
import { openNote, type Sealed } from "@/lib/crypto/seal";
import type { AssetFamily } from "@/lib/catalogue";

type Note = { to?: string; from?: string; message?: string; occasion?: string };

const LINES: Record<string, string> = {
  birthday: "Happy birthday", wedding: "For your wedding", baby: "Welcome, little one", graduation: "Congratulations, graduate",
  "thank-you": "Thank you", anniversary: "Happy work anniversary", "just-because": "Just because", sample: "A sample gift",
};

export default function CardClient(p: {
  id: string; sample: boolean; protectedGift: boolean; sealedNote: Sealed | null; front: number[]; family: AssetFamily;
  basketPlain: string; ribbonLabel: string; sealIso: string | null; occasion: string;
}) {
  const [seed, setSeed] = useState<Uint8Array | null>(null);
  const [missing, setMissing] = useState(false);
  const [pass, setPass] = useState("");
  const [passTry, setPassTry] = useState("");
  const [note, setNote] = useState<Note | null>(p.sample ? { to: "Maya", from: "Aunt Rita", message: "A little piece of something that grows. Open it whenever you like; it will be worth whatever it's worth that day, in your own money." } : null);
  const [noteErr, setNoteErr] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);

  // The key lives only in the #fragment. Read it, drop it from the address bar, make the QR here.
  useEffect(() => {
    if (p.sample) {
      QRCode.toDataURL(`${location.origin}/g/sample`, { margin: 1, width: 420, color: { dark: "#24203f", light: "#ffffff" } }).then(setQr);
      return;
    }
    const s = window.location.hash.length > 1 ? fragmentToSeed(window.location.hash) : null;
    history.replaceState(null, "", window.location.pathname);
    if (!s) { setMissing(true); return; }
    setSeed(s);
    QRCode.toDataURL(`${location.origin}/g/${p.id}#${seedToFragment(s)}`, { margin: 1, width: 420, errorCorrectionLevel: "M", color: { dark: "#24203f", light: "#ffffff" } }).then(setQr);
  }, [p.id, p.sample]);

  useEffect(() => {
    if (!seed || !p.sealedNote) return;
    if (p.protectedGift && !pass) return;
    (async () => {
      const k = p.protectedGift ? await protectSeed(seed, pass) : seed;
      const n = await openNote<Note>(k, p.sealedNote!).catch(() => null);
      if (n) { setNote(n); setNoteErr(null); } else setNoteErr("That passphrase doesn't open the message. The card will print without it.");
    })();
  }, [seed, pass, p.sealedNote, p.protectedGift]);

  if (missing) {
    return (
      <section className="section">
        <div className="col stack">
          <h1>This card needs the gift&apos;s link</h1>
          <p className="lede">The QR on the card opens the gift, so it&apos;s made from the private part of the link, which only your browser has. Open the card from the page you saw after wrapping the gift, or from My gifts.</p>
          <div className="row"><Link className="btn btn-primary" href="/me">My gifts</Link><Link className="btn btn-quiet" href="/card/sample">See a sample card</Link></div>
        </div>
      </section>
    );
  }

  const line = LINES[note?.occasion ?? p.occasion] ?? "A gift for you";
  const seal = p.sealIso ? new Date(p.sealIso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : null;

  return (
    <>
      <section className="table-band no-print" style={{ padding: "32px 0 24px" }}>
        <div className="col stack">
          <h1>Print the card</h1>
          <p className="lede">An A5 sheet, printed on both sides and folded once. The QR opens the gift, so treat the printed card like cash in an envelope.</p>
          {p.sample && <p className="small"><span className="badge">Sample card</span> The QR on this one opens the sample gift.</p>}
          {p.protectedGift && !note && (
            <form className="stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); setPass(passTry); }}>
              <div className="field">
                <label htmlFor="pp">Your passphrase, to print the message</label>
                <input id="pp" className="input" type="password" autoComplete="off" value={passTry} onChange={(e) => setPassTry(e.target.value)} />
                <span className="hint">It stays in this browser. The card never shows the passphrase; tell them separately.</span>
              </div>
              <div className="row"><button className="btn btn-quiet btn-sm" type="submit" disabled={passTry.length < 4}>Show the message</button></div>
              {noteErr && <div className="error-box" role="alert"><p>{noteErr}</p></div>}
            </form>
          )}
          <div className="row">
            <button className="btn btn-primary" onClick={() => window.print()} disabled={!qr}>Print or save as PDF</button>
            <span className="small faint">Choose A5, landscape, two-sided (flip on short edge), no margins.</span>
          </div>
        </div>
      </section>

      <div className="card-sheet">
        <p className="small faint no-print">Outside: back on the left, front on the right. Fold along the dashed line.</p>
        <div className="card-spread" aria-label="Outside of the card">
          <div className="card-back">
            <span className="card-mark"><Knot size={34} /> Keepsake</span>
            <p>No crypto knowledge needed.</p>
            <p className="card-fine">The gift opens in your own currency. Tokenized assets track a real price and can go down as well as up.</p>
          </div>
          <div className="card-front">
            <div className="card-art"><GiftBox values={p.front} family={p.family} label={p.ribbonLabel} compact /></div>
            <p className="card-occasion">{line}{note?.to ? `, ${note.to}` : ""}</p>
            <p className="card-sub">Inside: {p.basketPlain}</p>
          </div>
        </div>

        <p className="small faint no-print">Inside: the message on the left, the QR on the right.</p>
        <div className="card-spread" aria-label="Inside of the card">
          <div className="card-inside-l">
            {note?.message ? (
              <>
                {note.to && <p className="card-hand">Dear {note.to},</p>}
                <p className="card-hand">{note.message}</p>
                {note.from && <p className="card-hand" style={{ textAlign: "right" }}>{note.from}</p>}
              </>
            ) : (
              <p className="card-hand card-blank">{p.protectedGift && !note ? "Add your passphrase above to print the message here, or write one by hand." : "Write your message here."}</p>
            )}
          </div>
          <div className="card-inside-r">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="QR code that opens the gift" className="card-qr" />
            ) : (
              <div className="card-qr skel" aria-hidden="true" />
            )}
            <ol className="card-steps">
              <li>Scan the code with your phone camera</li>
              <li>Sign in with Google or email, or skip it</li>
              <li>Untie the ribbon</li>
            </ol>
            {p.protectedGift && <p className="card-fine">You&apos;ll also need the passphrase{note?.from ? ` from ${note.from}` : ""}.</p>}
            {seal && <p className="card-fine">Sealed until {seal}. You can accept it before then; it opens on the day.</p>}
          </div>
        </div>
      </div>
    </>
  );
}
