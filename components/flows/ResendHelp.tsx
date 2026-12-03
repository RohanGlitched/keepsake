"use client";
import Link from "next/link";
import { useState } from "react";
import { resendMessage } from "./copy";
import "./flows.css";

/** A dead or cut-off link is recoverable: tell the person exactly what to ask for, and make it one tap. */
export default function ResendHelp({ title = "This link did not open", reason }: { title?: string; reason?: string }) {
  const [copied, setCopied] = useState(false);
  const text = encodeURIComponent(resendMessage);
  return (
    <section className="fl-page">
      <div className="col">
        <h1>{title}</h1>
        <p className="lede">{reason ?? "Nothing is lost. The gift is still waiting for you, but the link you tapped is cut short or from somewhere else. Long links often get trimmed by chat apps."}</p>
        <div className="fl-card">
          <h2 style={{ fontSize: 20 }}>Ask the sender to send it again</h2>
          <p className="muted">Send them this message. It tells them exactly what to do.</p>
          <blockquote className="fl-quote">{resendMessage}</blockquote>
          <div className="row">
            <a className="btn btn-primary" href={`https://wa.me/?text=${text}`} target="_blank" rel="noreferrer">Send on WhatsApp</a>
            <a className="btn btn-quiet" href={`mailto:?subject=${encodeURIComponent("Please resend my gift link")}&body=${text}`}>Email it</a>
            <button className="btn btn-quiet" onClick={() => navigator.clipboard?.writeText(resendMessage).then(() => setCopied(true)).catch(() => {})}>{copied ? "Copied" : "Copy the message"}</button>
          </div>
        </div>
        <ul className="fl-list">
          <li><strong>Open the whole link.</strong> <span className="muted">It ends with a long string of letters after a # sign. If your app shows only part of it, tap the link itself instead of copying.</span></li>
          <li><strong>Try another app.</strong> <span className="muted">If it fails inside WhatsApp, Telegram or an email app, copy the link and paste it into your phone&apos;s main browser.</span></li>
          <li><strong>Have a printed card?</strong> <span className="muted">Scan its QR code with your phone camera instead.</span></li>
        </ul>
        <div className="row">
          <Link className="btn btn-quiet" href="/g/sample">See what a gift looks like</Link>
          <Link className="btn btn-quiet" href="/">Go to Keepsake</Link>
        </div>
      </div>
    </section>
  );
}
