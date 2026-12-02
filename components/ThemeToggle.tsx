"use client";
import { useEffect, useState } from "react";

type T = "system" | "light" | "dark";
export default function ThemeToggle() {
  const [t, setT] = useState<T>("system");
  useEffect(() => {
    try { const s = localStorage.getItem("keepsake.theme"); if (s === "light" || s === "dark") setT(s); } catch {}
  }, []);
  const set = (v: T) => {
    setT(v);
    try {
      if (v === "system") { localStorage.removeItem("keepsake.theme"); delete document.documentElement.dataset.theme; }
      else { localStorage.setItem("keepsake.theme", v); document.documentElement.dataset.theme = v; }
    } catch {}
  };
  return (
    <div role="group" aria-label="Colour theme" className="theme-toggle">
      {(["system", "light", "dark"] as T[]).map((v) => (
        <button key={v} aria-pressed={t === v} onClick={() => set(v)}>{v === "system" ? "Auto" : v === "light" ? "Daylight" : "Inside the box"}</button>
      ))}
    </div>
  );
}
