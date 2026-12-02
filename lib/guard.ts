import "server-only";
import { BASKETS, candidateByMint, practiceByMint } from "./catalogue";
import { getRwa, getTokenInfo, getCoin } from "./market";
import { readMints } from "./rpc";

// Fake-token guard (SPEC 5.5). Identity comes from Coingecko's issuer mapping (/rwas/{id}?tokens=true
// and /coins/{id}); authority and extension facts come from Solana RPC, because GeckoTerminal's
// authority fields can disagree with the chain (SPYx shows mint_authority null; RPC shows one).

export type Verdict = {
  mint: string;
  verdict: "real" | "practice" | "unknown" | "invalid";
  headline: string;
  detail: string[];
  facts: {
    name?: string; symbol?: string; issuer?: string; cgId?: string | null; gtScore?: number | null; gtVerified?: boolean | null; holders?: number | null;
    program?: string; extensions?: string[]; paused?: boolean; permanentDelegate?: string | null; mintAuthority?: string | null; freezeAuthority?: string | null;
  };
};

export async function guard(mint: string): Promise<Verdict> {
  const pr = practiceByMint(mint);
  if (pr) {
    return {
      mint, verdict: "practice",
      headline: `Practice token: ${pr[1].symbol}, a devnet stand-in for ${pr[1].mirrors}`,
      detail: ["Keepsake made this token on Solana devnet for practice gifts. It has no market value. It carries the same issuer powers as the real token it mirrors."],
      facts: { symbol: pr[1].symbol },
    };
  }
  const [info, mints] = await Promise.all([getTokenInfo(mint), readMints([mint])]);
  const st = mints[mint];
  if (!st && !info.data) return { mint, verdict: "invalid", headline: "Not a token mint on Solana", detail: ["Neither Solana nor GeckoTerminal knows this address as a token."], facts: {} };

  // Identity: is this mint listed by Coingecko as an issuer token of a real-world asset we know?
  const known = candidateByMint(mint);
  let rwaListed: { asset: string; issuer?: string } | null = null;
  for (const b of BASKETS) {
    if (!b.rwaId) continue;
    const r = await getRwa(b.rwaId);
    const t = r.data?.tokens.find((x) => x.platforms?.solana === mint);
    if (t) { rwaListed = { asset: r.data!.name, issuer: t.issuer_details?.name }; break; }
  }
  const cgId = info.data?.coingecko_coin_id ?? known?.cgId ?? null;
  const coin = cgId ? await getCoin(cgId) : null;
  const mintMatch = coin?.data?.detail_platforms?.solana?.contract_address === mint;

  const facts: Verdict["facts"] = {
    name: info.data?.name, symbol: info.data?.symbol, cgId, gtScore: info.data?.gt_score ?? null, gtVerified: info.data?.gt_verified ?? null,
    holders: info.data?.holders?.count ?? null, program: st?.owner, extensions: st?.extensions, paused: st?.paused, permanentDelegate: st?.permanentDelegate,
    mintAuthority: st?.mintAuthority, freezeAuthority: st?.freezeAuthority, issuer: rwaListed?.issuer ?? known?.issuer,
  };
  const powers: string[] = [];
  if (st?.permanentDelegate) powers.push("the issuer can move or burn tokens from any account (permanent delegate)");
  if (st?.extensions.includes("pausableConfig")) powers.push(`the issuer can pause all transfers${st.paused ? ", and they are paused right now" : ""}`);
  if (st?.freezeAuthority) powers.push("the issuer can freeze accounts");
  if (st?.transferFeeBps != null) powers.push(`a transfer fee is configured (${st.transferFeeBps / 100}% now)`);

  if ((rwaListed || known) && mintMatch) {
    const what = rwaListed?.asset ?? known?.name ?? info.data?.name ?? "this asset";
    return {
      mint, verdict: "real",
      headline: `Real: ${info.data?.name ?? known?.name} by ${facts.issuer ?? "its issuer"}, Coingecko id ${cgId}`,
      detail: [
        `Coingecko lists this exact mint as an issuer token for ${what}${mintMatch ? ", and its listing matches the mint address" : ""}.`,
        info.data?.gt_verified ? `GeckoTerminal marks it verified (score ${Math.round(info.data.gt_score ?? 0)}/100, ${info.data.holders?.count?.toLocaleString("en") ?? "?"} holders).` : "GeckoTerminal doesn't mark it verified.",
        powers.length ? `Issuer powers, read from Solana: ${powers.join("; ")}.` : "No issuer powers beyond the basics.",
      ],
      facts,
    };
  }
  return {
    mint, verdict: "unknown",
    headline: "Not a known tokenized asset: Coingecko doesn't list this mint for any real-world asset",
    detail: [
      info.data ? `It calls itself "${info.data.name}" (${info.data.symbol}), but a name costs nothing to copy.` : "There's no market data for it on GeckoTerminal.",
      cgId ? `Its Coingecko listing (${cgId}) ${mintMatch ? "matches" : "does not match"} this address.` : "It has no Coingecko listing.",
      "Keepsake would never put this in a gift.",
    ],
    facts,
  };
}
