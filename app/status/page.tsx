import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/site/Ui";
import VerifyOnChain from "@/components/VerifyOnChain";
import { GET as health } from "@/app/api/health/route";

export const revalidate = 60;
export const metadata: Metadata = { title: "Status", description: "Whether Keepsake can send gifts right now, the fee wallet balance, and how many Coingecko calls the app has used this month." };

type H = {
  cluster: string; program: string; relayer: string | null; balanceSol: number | null;
  classes: Record<string, string>;
  capabilities: { coingecko: string; sending: string; off: string[] };
  coingecko: { month: string; calls: number; budget: number };
  keeper?: { state: string; lastRunAt?: string; ageMinutes?: number | null; staleAfterMinutes?: number; live?: number; checked?: number; acted?: number; errors?: number };
  rentLocked?: { liveGifts: number | null; estimatedSol: number | null; perGiftSol: number };
};

export default async function Status() {
  const h = (await (await health()).json().catch(() => null)) as H | null;
  const keeperOk = !h?.keeper || h.keeper.state === "ok";
  const ok = h && h.capabilities.off.length === 0 && h.capabilities.sending === "ok" && keeperOk;
  return (
    <>
      <PageHero title="Status" lede={h ? (ok ? "Everything is working: prices are live, gifts can be sent and the keeper is running." : "Something needs attention. Pages still work; the list below says what.") : "The status check could not run just now. Try again in a minute."} />
      {h && (
        <section className="k-sec" style={{ paddingTop: 8 }}>
          <div className="wide">
            {h.capabilities.off.length > 0 && <div className="notice" role="status"><span>{h.capabilities.off.join(" ")}</span></div>}
            <table className="data-table k-solid" style={{ marginTop: 18 }}>
              <thead><tr><th>Part</th><th>State</th></tr></thead>
              <tbody>
                <tr><td data-label="">Live prices (Coingecko)</td><td data-label="State">{h.capabilities.coingecko === "ok" ? "Working" : "Key missing"}</td></tr>
                <tr><td data-label="">Sending and opening gifts</td><td data-label="State">{h.capabilities.sending === "ok" ? "Working" : h.capabilities.sending === "paused-low-balance" ? "Paused while the fee wallet is topped up" : "Off (read-only)"}</td></tr>
                <tr><td data-label="">Fee wallet, devnet practice float</td><td data-label="State" className="tabular">{h.balanceSol == null ? "Unknown" : `${h.balanceSol.toFixed(3)} SOL on ${h.cluster}`}</td></tr>
                {h.keeper && (
                  <tr><td data-label="">Keeper (opens sealed gifts, refunds pots)</td><td data-label="State" className="tabular">
                    {h.keeper.state === "never-ran" ? "Has not reported yet" : <>{h.keeper.state === "ok" ? "Running" : "Behind"}: last run {h.keeper.ageMinutes != null ? (h.keeper.ageMinutes < 1 ? "under a minute ago" : `${h.keeper.ageMinutes} min ago`) : "unknown"}{h.keeper.staleAfterMinutes ? ` (it should run every ${Math.round(h.keeper.staleAfterMinutes / 3) || 5} min)` : ""}{h.keeper.live != null ? `, ${h.keeper.live} live gifts watched` : ""}{h.keeper.errors ? `, ${h.keeper.errors} errors` : ""}</>}
                  </td></tr>
                )}
                {h.rentLocked && h.rentLocked.liveGifts != null && (
                  <tr><td data-label="">Rent held for live gifts</td><td data-label="State" className="tabular">{h.rentLocked.estimatedSol} SOL across {h.rentLocked.liveGifts} unfinished gifts (about {h.rentLocked.perGiftSol} SOL each), returned when a gift is opened or taken back</td></tr>
                )}
                <tr><td data-label="">Coingecko calls this month</td><td data-label="State" className="tabular">{h.coingecko.calls.toLocaleString("en")} of a {h.coingecko.budget.toLocaleString("en")} budget, counted by the app</td></tr>
                <tr><td data-label="">Gift program</td><td data-label="State"><a href={`https://explorer.solana.com/address/${h.program}?cluster=${h.cluster}`} target="_blank" rel="noreferrer">{h.program.slice(0, 8)}… on {h.cluster}</a></td></tr>
              </tbody>
            </table>
            <div style={{ marginTop: 24, maxWidth: 720 }}><VerifyOnChain /></div>
            <p className="small muted" style={{ marginTop: 16 }}>Keepsake is in practice mode on Solana devnet. <Link href="/docs/practice">What that means</Link>. <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data provided by Coingecko</a>.</p>
          </div>
        </section>
      )}
    </>
  );
}
