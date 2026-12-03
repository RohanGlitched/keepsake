"use client";
// The gift ceremony: a sealed pass under frosted glass that hides the amount and the price line, with the sender's
// name crisp on top. Opening takes about 2.5 s: the frost clears left to right while the real price history draws
// itself across the pass, the amount counts up, and the pass settles with a small lift. The price line is the
// only flourish. Reduced motion clears the frost at once with a short fade.
import { useEffect, useRef, useState } from "react";
import Pass, { type PassProps } from "@/components/Pass";
import "./flows.css";

type Props = Omit<PassProps, "state" | "onOpened" | "autoplay"> & {
  phase: "closed" | "opening" | "opened";
  onOpened: () => void;
  /** The sender's name, shown crisp on the frosted pass. */
  from?: string | null;
  /** Gifts that cannot be opened (cancelled, paused) are shown without frost. */
  tied?: boolean;
};

const reduced = () => {
  try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
};

export default function GiftStage({ phase, onOpened, tied = true, from, ...pass }: Props) {
  const [wrap, setWrap] = useState<"tied" | "untying" | "free">(phase === "opened" || !tied ? "free" : "tied");
  const [passOpen, setPassOpen] = useState(phase === "opened");
  const timers = useRef<number[]>([]);
  useEffect(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (phase === "closed") { setWrap(tied ? "tied" : "free"); setPassOpen(false); return; }
    if (wrap === "free") { setPassOpen(true); return; }
    if (reduced()) { setWrap("free"); setPassOpen(true); return; }
    // About 2.5 s: the frost clears from left to right (1.5 s) while, a moment in, the real price line draws and the
    // amount counts up; the pass then settles with a small lift.
    setWrap("untying");
    timers.current.push(window.setTimeout(() => setPassOpen(true), 400), window.setTimeout(() => setWrap("free"), 1800));
    return () => { timers.current.forEach(clearTimeout); timers.current = []; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, tied]);

  return (
    <div className={`gs${wrap === "untying" ? " is-untying" : ""}${phase === "opened" ? " is-open" : ""}`} data-wrap={wrap}>
      <div className="gs-lift">
        <Pass {...pass} state={passOpen && phase !== "closed" ? "opened" : "sealed"} onOpened={onOpened} />
        {wrap !== "free" && (
          <div className="gs-wrap" aria-hidden="true">
            <div className="gs-frost">
              <span className="gs-from">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="2" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg>
                {from ? `From ${from}` : "A sealed gift"}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
