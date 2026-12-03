"use client";
import Link from "next/link";
import "./flows.css";
import { useState } from "react";

/** Link, copy, share intents and QR: used when a gift is wrapped and when a practice gift is made. */
export default function SharePanel({ link, qr, name, cardLink, openTab }: { link: string; qr: string; name?: string; cardLink?: string; openTab?: boolean }) {
  const [copied, setCopied] = useState(false);
  const text = encodeURIComponent(`A gift for you${name ? `, ${name}` : ""}: `);
  const url = encodeURIComponent(link);
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="fl-linkbox">
        <code>{link}</code>
        <button className="btn btn-primary btn-sm" onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true)).catch(() => {})}>{copied ? "Copied" : "Copy link"}</button>
      </div>
      <div className="row">
        <a className="btn btn-quiet btn-sm" href={`https://wa.me/?text=${text}${url}`} target="_blank" rel="noreferrer">WhatsApp</a>
        <a className="btn btn-quiet btn-sm" href={`https://t.me/share/url?url=${url}&text=${text}`} target="_blank" rel="noreferrer">Telegram</a>
        <a className="btn btn-quiet btn-sm" href={`mailto:?subject=${encodeURIComponent("A gift for you")}&body=${text}${url}`}>Email</a>
        {cardLink && <Link className="btn btn-quiet btn-sm" href={cardLink}>Print the card</Link>}
        {openTab && <a className="btn btn-primary btn-sm" href={link} target="_blank" rel="noreferrer">Open it in a new tab</a>}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="fl-qr" src={qr} alt="QR code for the gift link" />
    </div>
  );
}
