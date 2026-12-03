"use client";
import { useEffect, useState } from "react";
import "./flows.css";

type Cap = { sending: string; coingecko: string; off: string[] };

/** Says plainly when the server is in read-only mode (no relayer key, low fee balance, or no Coingecko key). */
export default function CapabilityBanner({ need = "send" }: { need?: "send" | "read" }) {
  const [cap, setCap] = useState<Cap | null>(null);
  useEffect(() => {
    fetch("/api/health").then((r) => r.json()).then((j) => setCap(j.capabilities ?? null)).catch(() => {});
  }, []);
  if (!cap) return null;
  const lines: string[] = [];
  if (need === "send" && cap.sending === "relayer-missing") lines.push("Keepsake is in read-only mode right now: you can look around and get quotes, but sending, opening and chip-ins are switched off.");
  if (need === "send" && cap.sending === "paused-low-balance") lines.push("New gifts and chip-ins are paused for a short while because the fee wallet is being topped up. Everything already made still opens.");
  if (cap.coingecko === "key-missing") lines.push("Live prices are off right now, so values and quotes may be missing.");
  if (!lines.length) return null;
  return <div className="fl-note" role="status">{lines.map((l) => <p key={l}><strong>Heads up.</strong> {l}</p>)}</div>;
}
