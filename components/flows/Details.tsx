import type { ReactNode } from "react";

/** Technical names (token symbol, issuer ids, standards) live here so the main path stays plain. */
export default function Details({ title = "Details for the curious", children }: { title?: string; children: ReactNode }) {
  return (
    <details className="details-fold">
      <summary>{title}</summary>
      <div className="stack" style={{ gap: 8, paddingTop: 8 }}>{children}</div>
    </details>
  );
}
