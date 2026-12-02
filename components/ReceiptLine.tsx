import Link from "next/link";
import type { Receipt } from "@/lib/choose";
import Attr from "./Attr";

const usd = (v: number | null) => (v == null ? "—" : v >= 1000 ? `$${v.toLocaleString("en", { maximumFractionDigits: 2 })}` : `$${v.toFixed(2)}`);
const big = (v: number | null) => (v == null ? "—" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v)}`);

export default function ReceiptLine({ receipt, hash, full = false }: { receipt: Receipt; hash: string; full?: boolean }) {
  const rows = full ? receipt.rows : receipt.rows.slice(0, 3);
  return (
    <div className="receipt slip">
      <p className="receipt-line">{receipt.line}</p>
      <ul className="receipt-rows">
        {rows.map((r) => {
          const chosen = r.symbol === receipt.chosen;
          return (
            <li key={r.mint} className={chosen ? "chosen" : r.excluded ? "out" : ""}>
              <span className="sym">
                <strong>{r.symbol}</strong> <span className="faint small">{r.issuer}</span>
              </span>
              <span className="tabular">{usd(r.fillUsd)}</span>
              <span className="tabular">{r.costVsRefPct == null ? "—" : `${r.costVsRefPct > 0 ? "+" : ""}${r.costVsRefPct.toFixed(2)}%`}</span>
              <span className="tabular">{big(r.poolsUsd)}</span>
              <span className="small">{chosen ? "Chosen" : r.excluded ?? "Passed, not cheapest"}</span>
            </li>
          );
        })}
      </ul>
      <p className="small faint">
        Price paid per token for ${receipt.amountUsd} from a live Jupiter quote, against a reference of {usd(receipt.refUsd)} (median of {receipt.refSources.length} prices). Pools: Solana liquidity.{" "}
        <Link href={`/r/${hash}`}>Full receipt</Link>
      </p>
      <Attr at={Date.parse(receipt.at)} gt />
    </div>
  );
}
