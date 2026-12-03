import type { Metadata } from "next";
import { ELIGIBILITY_VERSION, NO_STOCKS, SANCTIONED } from "@/lib/eligibility";
import { countryName } from "@/lib/fiat";
import { DocHead } from "@/components/site/Ui";

export const metadata: Metadata = { title: "Where it works", description: "Which countries can receive which Keepsake gifts, and what happens when a country cannot hold stocks." };
export const revalidate = 3600;

export default function Where() {
  const swaps = NO_STOCKS.map((c) => countryName(c)).sort();
  return (
    <>
      <DocHead title="Where it works" lede="Tokenized stocks are not offered to people everywhere. Keepsake checks the country before you send, so a gift never lands where it cannot be held." />
      <p>
        Rules as of {new Date(ELIGIBILITY_VERSION + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}: the strictest combination of the issuers&apos; own published restrictions. The sender says where the person lives, and the recipient confirms it before they open.
      </p>
      <h2>Stock gifts become gold in</h2>
      <p>{swaps.join(", ")}.</p>
      <p>Stocks are not offered to people living there. Gold, Bitcoin, dollars and euros still are, except one gold token for people in the United States, which the check handles for you.</p>
      <h2>Not available in</h2>
      <p>{SANCTIONED.map((c) => countryName(c)).sort().join(", ")}.</p>
      <h2>If someone moves</h2>
      <p>On mainnet, a stock gift for someone now living in a country where stocks are not offered would convert to gold when it opens. In practice mode it opens as it is. This is a limit worth knowing: see <a href="/docs/limits">Limits</a>.</p>
    </>
  );
}
