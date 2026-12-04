"use client";
import CurrencyChips from "@/components/flows/CurrencyChips";

/** Currency control for the landing and pricing pages: the same chip row and search sheet the gift page uses. */
export default function CurrencyPicker({ value, compact = false }: { value: string; compact?: boolean; id?: string }) {
  return (
    <span className="cur-picker">
      {!compact && <span className="faint small" aria-hidden="true">Prices in</span>}
      <CurrencyChips value={value} label="Prices in" />
    </span>
  );
}
