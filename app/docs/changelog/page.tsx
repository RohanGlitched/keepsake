import type { Metadata } from "next";
import Link from "next/link";
import { DocHead } from "@/components/site/Ui";

export const metadata: Metadata = { title: "Changelog", description: "What changed in Keepsake and when." };

const LOG: [string, string, string[]][] = [
  ["4 December 2026", "A new look and clearer words", ["A new design: gifts are cards whose line is the real price history, with a light and a dark mode.", "Plain-language copy throughout, with technical words moved into details.", "Docs split into pages, a longer Safety page, and an About page."]],
  ["4 December 2026", "Pots, Blinks and the keeper", ["Pot chip-in Blink and Solana Pay QR, with a chained thank-you card.", "Organiser can cancel a pot and refund every guest.", "A keeper job that opens accepted gifts after their date.", "A practice gift without a wallet."]],
  ["2 December 2026", "First practice release", ["Gift program on devnet with 22 tests.", "Send a gift, open it, sealed gifts, group pots, printable cards, My gifts, live receipts and the token check."]],
];

export default function Changelog() {
  return (
    <>
      <DocHead title="Changelog" lede="The newest change is first." />
      {LOG.map(([d, t, items]) => (
        <section key={d}>
          <h2>{t}</h2>
          <p className="faint small">{d}</p>
          <ul className="k-ul">{items.map((i) => <li key={i}>{i}</li>)}</ul>
        </section>
      ))}
      <p><Link href="/send">Send a practice gift</Link> or <Link href="/g/sample">open the sample</Link>.</p>
    </>
  );
}
