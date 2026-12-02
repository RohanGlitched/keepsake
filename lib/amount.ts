// Raw token amounts vs what people see. Token-2022 "scaled UI amount" mints (xStocks, Ondo)
// carry a multiplier that changes on corporate actions. The one that counts is `newMultiplier`
// once `newMultiplierEffectiveTimestamp` has passed. The raw balance never changes.

export type ScaledUi = { multiplier: number; newMultiplier: number; newMultiplierEffectiveTimestamp: number };

export function effectiveMultiplier(cfg: ScaledUi | null | undefined, nowSec = Math.floor(Date.now() / 1000)): number {
  if (!cfg) return 1;
  const m = nowSec >= cfg.newMultiplierEffectiveTimestamp ? cfg.newMultiplier : cfg.multiplier;
  return Number.isFinite(m) && m > 0 ? m : 1;
}

export function rawToUi(raw: bigint | number | string, decimals: number, multiplier = 1): number {
  const r = typeof raw === "bigint" ? raw : BigInt(String(raw).split(".")[0] || "0");
  const whole = r / 10n ** BigInt(decimals);
  const frac = r % 10n ** BigInt(decimals);
  const base = Number(whole) + Number(frac) / 10 ** decimals;
  return base * multiplier;
}

export function uiToRaw(ui: number, decimals: number, multiplier = 1): bigint {
  if (!Number.isFinite(ui) || ui <= 0) return 0n;
  const base = ui / multiplier;
  // floor so we never promise more than exists
  const s = base.toFixed(decimals);
  const [w, f = ""] = s.split(".");
  return BigInt(w) * 10n ** BigInt(decimals) + BigInt((f + "0".repeat(decimals)).slice(0, decimals) || "0");
}

/** Reads the scaledUiAmountConfig from a jsonParsed mint account, if present. */
export function scaledUiFromParsed(parsed: unknown): ScaledUi | null {
  const exts = (parsed as { info?: { extensions?: { extension: string; state: Record<string, unknown> }[] } })?.info?.extensions;
  const e = exts?.find((x) => x.extension === "scaledUiAmountConfig");
  if (!e) return null;
  return {
    multiplier: Number(e.state.multiplier),
    newMultiplier: Number(e.state.newMultiplier),
    newMultiplierEffectiveTimestamp: Number(e.state.newMultiplierEffectiveTimestamp),
  };
}

export function formatTokenAmount(ui: number, maxSig = 6) {
  if (!Number.isFinite(ui)) return "—";
  if (ui === 0) return "0";
  const digits = ui >= 1 ? Math.max(2, maxSig - Math.floor(Math.log10(ui)) - 1) : maxSig;
  return ui.toLocaleString("en", { maximumFractionDigits: Math.min(digits, 9) });
}

export const OUNCE_GRAMS = 31.1034768;
