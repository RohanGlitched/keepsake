"use client";
import { useState } from "react";
import Pass, { type PassAsset } from "@/components/Pass";

export type StagePass = { asset: PassAsset; values: number[]; times: number[]; given: number };

/** The hero: three passes stacked, the front one opens by itself once. Touch or hover tilts the stack. */
export default function HeroStage({ passes, fiat, forLine }: { passes: StagePass[]; fiat: string; forLine: string }) {
  const [key, setKey] = useState(0);
  const [tilt, setTilt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [front, ...back] = passes;
  return (
    <div className="k-stage-wrap">
      <div
        className="k-stage"
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse") return;
          const r = e.currentTarget.getBoundingClientRect();
          setTilt({ x: ((e.clientX - r.left) / r.width - 0.5) * 8, y: -((e.clientY - r.top) / r.height - 0.5) * 6 });
        }}
        onPointerLeave={() => setTilt({ x: 0, y: 0 })}
      >
        <div className="k-tilt" style={{ transform: `rotateX(${tilt.y}deg) rotateY(${tilt.x}deg)` }}>
          {back.slice(0, 2).reverse().map((p, i, arr) => (
            <div key={p.asset} className={`k-back k-back-${arr.length - i}`}>
              <Pass {...p} fiat={fiat} strip scrub={false} label="" />
            </div>
          ))}
          <div className="k-front">
            <Pass {...front} fiat={fiat} autoplay delay={350} replayKey={key} forLine={forLine} />
          </div>
        </div>
      </div>
      <div className="k-attrib">
        <span>Sample: what a gift made a year ago is worth today</span>
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a>
        <button type="button" className="k-linkbtn" onClick={() => setKey((k) => k + 1)}>Replay</button>
      </div>
    </div>
  );
}
