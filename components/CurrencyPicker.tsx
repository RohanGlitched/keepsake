"use client";
import { useRouter } from "next/navigation";
import { FIATS, fiatName } from "@/lib/fiat";

export default function CurrencyPicker({ value, compact = false, id = "cur" }: { value: string; compact?: boolean; id?: string }) {
  const router = useRouter();
  return (
    <span className="cur-picker">
      {!compact && <label htmlFor={id} className="faint small">Prices in</label>}
      <select
        id={id}
        className="select select-inline"
        value={value}
        aria-label="Currency"
        onChange={(e) => {
          document.cookie = `keepsake.cur=${e.target.value}; path=/; max-age=31536000; samesite=lax`;
          router.refresh();
        }}
      >
        {FIATS.map((f) => (
          <option key={f.code} value={f.code}>{f.code.toUpperCase()}: {f.name}</option>
        ))}
      </select>
      {!compact && <span className="sr-only">Currently {fiatName(value)}</span>}
    </span>
  );
}
