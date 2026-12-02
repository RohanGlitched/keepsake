"use client";
import { useState } from "react";
import { COUNTRIES, countryName } from "@/lib/fiat";
import { BASKETS } from "@/lib/catalogue";
import { basketFor, SANCTIONED } from "@/lib/eligibility";

export default function CountryCheck({ initial }: { initial: string }) {
  const [cc, setCc] = useState(COUNTRIES.some((c) => c.code === initial) ? initial : "IN");
  const name = countryName(cc);
  const banned = SANCTIONED.includes(cc);
  return (
    <div className="envelope">
      <div className="inner stack">
        <div className="field">
          <label htmlFor="cc">Where does the person you're giving to live?</label>
          <select id="cc" className="select" value={cc} onChange={(e) => setCc(e.target.value)}>
            {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </div>
        {banned ? (
          <p>Keepsake can&apos;t send gifts to people in {name}. These countries are under sanctions that every issuer we use follows.</p>
        ) : (
          <ul className="elig-list">
            {BASKETS.map((b) => {
              const e = basketFor(b, cc, name);
              return (
                <li key={b.id}>
                  <span>{b.plain}</span>
                  <span className={e.ok ? "ok" : "swap"}>{e.ok ? "Arrives as is" : "Becomes gold"}</span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="small faint">Rules dated Dec 2 2026, from the issuers&apos; own published restrictions. The recipient confirms where they live when they open the gift.</p>
      </div>
    </div>
  );
}
