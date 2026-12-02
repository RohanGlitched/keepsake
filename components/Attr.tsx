export function asOf(ts: number) {
  if (!ts) return null;
  return new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
}

export default function Attr({ at, gt = false, stale = false }: { at?: number; gt?: boolean; stale?: boolean }) {
  const t = at ? asOf(at) : null;
  return (
    <p className="attr">
      {t ? `As of ${t}${stale ? " (last good value)" : ""}. ` : ""}
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a>
      {gt && (
        <>
          {". "}
          <a href="https://www.geckoterminal.com" target="_blank" rel="noreferrer">On-chain data provided by GeckoTerminal</a>
        </>
      )}
    </p>
  );
}
