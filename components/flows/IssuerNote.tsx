import { PLAIN } from "./copy";
import "./flows.css";

/** The issuer-powers caveat, placed at the first trust point (before anyone opens or wraps a gift). */
export default function IssuerNote({ issuer, id }: { issuer?: string | null; id?: string }) {
  return (
    <div className="fl-warn" id={id}>
      <p><strong>Before you trust it.</strong> {issuer ? PLAIN.issuer(issuer) : PLAIN.issuerGeneric}</p>
    </div>
  );
}
