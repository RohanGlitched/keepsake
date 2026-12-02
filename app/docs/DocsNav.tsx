"use client";
import { useEffect, useState } from "react";
import Sheet from "@/components/Sheet";

export type DocSection = { id: string; label: string; glyph: "knot" | "seal" | "chart" | "vault" | "plug" | "map" | "flag" | "leaf" | "book" | "list" | "scale" };

// Small index-card glyphs for each divider tab. Strokes use currentColor.
function Glyph({ g }: { g: DocSection["glyph"] }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      {g === "knot" && <><path {...p} d="M10 10 C6 3 1 4 2 9 C3 13 8 12 10 10 Z" /><path {...p} d="M10 10 C14 4 19 5 18 9 C17 13 12 12 10 10 Z" /><path {...p} d="M9 11 L6 18 M11 11 L14 18" /></>}
      {g === "seal" && <><circle {...p} cx="10" cy="9" r="6" /><path {...p} d="M7 14 L5.5 19 L8.5 17.5 L10 19.5 M13 14 L14.5 19 L11.5 17.5" /></>}
      {g === "chart" && <path {...p} d="M2 15 L6 10 L9 12 L13 6 L18 9" />}
      {g === "vault" && <><rect {...p} x="2.5" y="4" width="15" height="12" rx="1.5" /><circle {...p} cx="10" cy="10" r="3" /><path {...p} d="M10 7 V5.5 M13 10 H14.5" /></>}
      {g === "plug" && <><path {...p} d="M7 2 V6 M13 2 V6" /><path {...p} d="M5 6 H15 V9 A5 5 0 0 1 5 9 Z" /><path {...p} d="M10 14 V18" /></>}
      {g === "map" && <><path {...p} d="M2 5 L7 3 L13 5 L18 3 V15 L13 17 L7 15 L2 17 Z" /><path {...p} d="M7 3 V15 M13 5 V17" /></>}
      {g === "flag" && <><path {...p} d="M4 18 V3" /><path {...p} d="M4 4 H15 L12.5 7.5 L15 11 H4" /></>}
      {g === "leaf" && <><path {...p} d="M4 16 C4 7 9 3 17 3 C17 11 13 16 4 16 Z" /><path {...p} d="M4 16 L11 9" /></>}
      {g === "book" && <><path {...p} d="M3 4 C6 3 8 3.5 10 5 C12 3.5 14 3 17 4 V16 C14 15 12 15.5 10 17 C8 15.5 6 15 3 16 Z" /><path {...p} d="M10 5 V17" /></>}
      {g === "list" && <path {...p} d="M6 5 H17 M6 10 H17 M6 15 H17 M3 5 H3.5 M3 10 H3.5 M3 15 H3.5" />}
      {g === "scale" && <><path {...p} d="M10 3 V17 M5 17 H15 M4 6 H16" /><path {...p} d="M4 6 L1.5 11 H6.5 Z M16 6 L13.5 11 H18.5 Z" /></>}
    </svg>
  );
}

export default function DocsNav({ sections }: { sections: DocSection[] }) {
  const [on, setOn] = useState(sections[0]?.id);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const els = sections.map((s) => document.getElementById(s.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis[0]) setOn(vis[0].target.id);
      },
      { rootMargin: "-90px 0px -60% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [sections]);

  const current = sections.find((s) => s.id === on);
  return (
    <>
      <nav className="dividers" aria-label="Booklet sections">
        {sections.map((s) => (
          <a key={s.id} href={`#${s.id}`} className={on === s.id ? "on" : undefined} aria-current={on === s.id ? "location" : undefined}>
            <Glyph g={s.glyph} /> {s.label}
          </a>
        ))}
      </nav>
      <button className="btn btn-quiet btn-sm sections-btn" onClick={() => setOpen(true)} aria-haspopup="dialog">
        Sections{current ? `: ${current.label}` : ""}
      </button>
      {open && (
        <Sheet title="Booklet sections" onClose={() => setOpen(false)}>
          <nav aria-label="Booklet sections">
            {sections.map((s) => (
              <a key={s.id} href={`#${s.id}`} onClick={() => setOpen(false)} style={{ gap: 12 }}>
                <span style={{ width: 20, height: 20, display: "inline-flex" }}><Glyph g={s.glyph} /></span> {s.label}
              </a>
            ))}
          </nav>
        </Sheet>
      )}
    </>
  );
}
