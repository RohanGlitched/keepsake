"use client";
import { useEffect, useRef } from "react";

export default function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    const first = ref.current?.querySelector<HTMLElement>("input, button, a");
    first?.focus();
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; prev?.focus(); };
  }, [onClose]);
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="grab" />
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: -6 }}>
          <button className="btn btn-quiet btn-sm" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </>
  );
}
