"use client";
// The gift ceremony: a sealed pass tied with a ribbon and bow. Opening takes about 2.7 seconds:
// the bow loosens and the ribbon slides away (1 s), the pass lifts, its price line draws and the amount counts up.
// Reduced motion skips the ribbon and swaps straight to the opened pass with a short fade.
import { useEffect, useRef, useState } from "react";
import Pass, { type PassProps } from "@/components/Pass";
import "./flows.css";

type Props = Omit<PassProps, "state" | "onOpened" | "autoplay"> & {
  phase: "closed" | "opening" | "opened";
  onOpened: () => void;
  /** Gifts that cannot be opened (cancelled, paused) are shown without a bow. */
  tied?: boolean;
};

const reduced = () => {
  try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
};

export default function GiftStage({ phase, onOpened, tied = true, ...pass }: Props) {
  const [wrap, setWrap] = useState<"tied" | "untying" | "free">(phase === "opened" || !tied ? "free" : "tied");
  const timer = useRef<number>(0);
  useEffect(() => {
    window.clearTimeout(timer.current);
    if (phase === "closed") { setWrap(tied ? "tied" : "free"); return; }
    if (wrap === "free") return;
    if (reduced()) { setWrap("free"); return; }
    setWrap("untying");
    timer.current = window.setTimeout(() => setWrap("free"), 1000);
    return () => window.clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, tied]);

  return (
    <div className={`gs${wrap === "untying" ? " is-untying" : ""}${phase === "opened" ? " is-open" : ""}`} data-wrap={wrap}>
      <div className="gs-lift">
        <Pass {...pass} state={wrap === "free" && phase !== "closed" ? "opened" : "sealed"} onOpened={onOpened} />
        {wrap !== "free" && (
          <div className="gs-wrap" aria-hidden="true">
            <i className="gs-rib gs-v" />
            <i className="gs-rib gs-h" />
            <svg className="gs-bow" viewBox="0 0 120 84" fill="none">
              <path className="gs-loop l" d="M60 46C44 20 14 12 12 30c-2 16 28 20 48 16Z" />
              <path className="gs-loop r" d="M60 46c16-26 46-34 48-16 2 16-28 20-48 16Z" />
              <path className="gs-tail l" d="M56 50 40 78l14-6 8 8 4-30Z" />
              <path className="gs-tail r" d="M64 50l16 28-14-6-8 8-4-30Z" />
              <rect className="gs-knot" x="49" y="37" width="22" height="20" rx="7" />
            </svg>
          </div>
        )}
      </div>
    </div>
  );
}
