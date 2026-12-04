import "server-only";
import { Connection, PublicKey } from "@solana/web3.js";
import { allCandidates, candidateByMint, practiceByMint } from "./catalogue";
import { getTokenInfo } from "./market";
import { cgSafe, cgUnanswered, TTL, type CgErrorKind } from "./cg";
import { mainnetConn, parseMint, type MintState } from "./rpc";

// Fake-token guard (SPEC 5.5). Identity comes from Coingecko: the coin that Coingecko lists at this exact
// mint (/coins/solana/contract/{mint}), cross-checked with GeckoTerminal's own mapping (/onchain/.../info).
// Authority and extension facts come from Solana RPC, because GeckoTerminal's authority fields can disagree
// with the chain. When RPC or GeckoTerminal give nothing, Coingecko still answers: a failed read is never
// reported as "not a token". The headline and the detail lines are built from the same facts.

export type Verdict = {
  mint: string;
  verdict: "real" | "practice" | "unknown" | "invalid";
  /**
   * False when Coingecko did not answer (no key, rate limited, budget used up, an error), so nothing was checked and nothing is claimed
   * about the token. `reason` says why. The headline then starts "Not checked", never "Not a known token".
   */
  checked: boolean;
  reason?: CgErrorKind;
  headline: string;
  detail: string[];
  /** Which sources actually answered, so a verdict can be audited. */
  sources: { coingecko: boolean; geckoterminal: boolean; solanaRpc: boolean };
  facts: {
    name?: string; symbol?: string; issuer?: string; cgId?: string | null; gtScore?: number | null; gtVerified?: boolean | null; holders?: number | null;
    program?: string; extensions?: string[]; paused?: boolean; permanentDelegate?: string | null; mintAuthority?: string | null; freezeAuthority?: string | null;
    categories?: string[];
  };
};

type ContractCoin = {
  id: string; symbol: string; name: string; market_cap_rank?: number | null; categories?: string[];
  detail_platforms?: Record<string, { decimal_place: number | null; contract_address: string }>;
};

const FALLBACK_RPC = process.env.SOLANA_RPC_MAINNET_FALLBACK || "https://solana-rpc.publicnode.com";
let fallback: Connection | null = null;

/** Reads a mint, telling "the account doesn't exist" (ok, null) from "the RPC failed" (not ok). */
async function readMint(mint: string): Promise<{ ok: boolean; state: MintState | null }> {
  const conns = [mainnetConn(), (fallback ??= new Connection(FALLBACK_RPC, "confirmed"))];
  for (const c of conns) {
    try {
      const res = await c.getParsedAccountInfo(new PublicKey(mint));
      const acc = res.value;
      if (!acc) return { ok: true, state: null };
      const raw = acc.data as unknown;
      const parsed = raw && !(raw instanceof Buffer) ? (raw as { parsed?: { type: string; info: Record<string, unknown> } }).parsed : undefined;
      return { ok: true, state: parsed?.type === "mint" ? parseMint(mint, acc.owner.toBase58(), parsed) : null };
    } catch {
      /* try the next endpoint */
    }
  }
  return { ok: false, state: null };
}

const TOKENIZED = /tokenized|real world assets|rwa/i;
const KNOWN_SYMBOLS = new Set([...allCandidates().map((c) => c.symbol.toUpperCase()), "USDC", "USDT", "SOL", "BTC", "WBTC", "ETH", "JUP", "BONK"]);

export async function guard(mint: string): Promise<Verdict> {
  const pr = practiceByMint(mint);
  if (pr) {
    return {
      mint, verdict: "practice", checked: true,
      headline: `Practice token: ${pr[1].symbol}, a devnet stand-in for ${pr[1].mirrors}`,
      detail: ["Keepsake made this token on Solana devnet for practice gifts. It has no market value. It carries the same issuer powers as the real token it mirrors."],
      sources: { coingecko: false, geckoterminal: false, solanaRpc: false },
      facts: { symbol: pr[1].symbol },
    };
  }
  const [info, listing, chain] = await Promise.all([
    getTokenInfo(mint),
    cgSafe<ContractCoin>(`/coins/solana/contract/${mint}`, TTL.coin),
    readMint(mint),
  ]);
  const coin = listing.data;
  // "Not found" is an answer (Coingecko has no such listing). A missing key, a 429, a spent budget or an outage is NOT an answer.
  const noAnswer = cgUnanswered(listing.error) || cgUnanswered(info.error);
  const why = (cgUnanswered(listing.error) ? listing.error : info.error) as CgErrorKind | undefined;
  const st = chain.state;
  const known = candidateByMint(mint);
  const sources = { coingecko: Boolean(coin) || Boolean(info.data), geckoterminal: Boolean(info.data), solanaRpc: chain.ok };

  const cgId = coin?.id ?? info.data?.coingecko_coin_id ?? null;
  const listedHere = coin?.detail_platforms?.solana?.contract_address === mint;
  const gtAgrees = !info.data?.coingecko_coin_id || !coin || info.data.coingecko_coin_id === coin.id;
  const tokenized = Boolean(coin?.categories?.some((c) => TOKENIZED.test(c)));
  const stable = Boolean(coin?.categories?.some((c) => /stablecoin/i.test(c)));
  const ranked = coin?.market_cap_rank != null && coin.market_cap_rank <= 500;
  const verified = Boolean(info.data?.gt_verified);
  const name = coin?.name ?? info.data?.name ?? known?.name;
  const symbol = coin?.symbol?.toUpperCase() ?? info.data?.symbol ?? known?.symbol;

  const facts: Verdict["facts"] = {
    name, symbol, cgId, gtScore: info.data?.gt_score ?? null, gtVerified: info.data?.gt_verified ?? null, holders: info.data?.holders?.count ?? null,
    program: st?.owner, extensions: st?.extensions, paused: st?.paused, permanentDelegate: st?.permanentDelegate,
    mintAuthority: st ? st.mintAuthority : info.data?.mint_authority ?? null, freezeAuthority: st ? st.freezeAuthority : info.data?.freeze_authority ?? null,
    issuer: known?.issuer, categories: coin?.categories?.filter((c) => !/ecosystem/i.test(c)).slice(0, 6),
  };
  const powers: string[] = [];
  if (st?.permanentDelegate) powers.push("the issuer can move or burn tokens from any account (permanent delegate)");
  if (st?.extensions.includes("pausableConfig")) powers.push(`the issuer can pause all transfers${st.paused ? ", and they are paused right now" : ""}`);
  if (st?.freezeAuthority) powers.push("the issuer can freeze accounts");
  if (st?.transferFeeBps != null) powers.push(`a transfer fee is configured (${st.transferFeeBps / 100}% now)`);
  const powerLine = st
    ? powers.length ? `Issuer powers, read from Solana: ${powers.join("; ")}.` : "No issuer powers beyond the basics, read from Solana."
    : chain.ok ? null : "Issuer powers couldn't be read from Solana right now, so none are claimed here.";
  const gtLine = info.data
    ? info.data.gt_verified
      ? `GeckoTerminal marks it verified (score ${Math.round(info.data.gt_score ?? 0)}/100, ${info.data.holders?.count?.toLocaleString("en") ?? "?"} holders).`
      : "GeckoTerminal doesn't mark it verified."
    : "GeckoTerminal has no page for it.";

  // 1. Not a token at all: Solana says so (or has no such account) and nobody lists it.
  if (!coin && !info.data) {
    if (chain.ok && !st) {
      return { mint, verdict: "invalid", checked: true, headline: "Not a token mint on Solana", detail: ["Solana has no token mint at this address, and Coingecko and GeckoTerminal don't know it."], sources, facts };
    }
    // Coingecko did not answer: say so. A real token (USDC, with no key) must never be called "not a known token".
    if (noAnswer) {
      const reasonText: Record<CgErrorKind, string> = {
        "key-missing": "no Coingecko key is set on this server",
        rate: "Coingecko is rate limiting this server right now",
        budget: "this month's Coingecko call budget is used up",
        "not-found": "Coingecko answered no",
        "bad-request": "Coingecko rejected the lookup",
        unavailable: "Coingecko did not answer",
      };
      return {
        mint, verdict: "unknown", checked: false, reason: why,
        headline: `Not checked: ${reasonText[why ?? "unavailable"]} (no key, rate limited or budget), so nothing is claimed about this address`,
        detail: [
          "The token was not looked up, so this says nothing for or against it. It is not the same as \"not a known token\".",
          st ? "It is a token mint on Solana." : "Solana couldn't be reached just now to say what the address is.",
          "Keepsake would never put an unchecked token in a gift.",
        ],
        sources, facts,
      };
    }
    return {
      mint, verdict: "unknown", checked: true,
      headline: "Not a known token: Coingecko has no listing for this address",
      detail: [
        st ? "It is a token mint on Solana, but Coingecko and GeckoTerminal have no market data for it." : "Coingecko has no listing for it, and Solana couldn't be reached just now to say what the address is. Treat it as unverified.",
        "Keepsake would never put this in a gift.",
      ],
      sources, facts,
    };
  }

  // 2. Coingecko lists exactly this address for a real asset.
  // Identity only: "this is the token Coingecko lists at this address". Nothing here says the token is good, safe or
  // worth holding; a memecoin that Coingecko lists at its own address is identified just the same. A reviewed address
  // that Coingecko can't confirm right now is NOT passed on the strength of our own list.
  if (coin && listedHere && gtAgrees) {
    const what = tokenized ? "a tokenized real-world asset" : stable ? "a stablecoin" : ranked ? "a ranked coin" : "a listed token";
    void verified;
    const lines = [
      `Coingecko lists this exact address as ${coin.name} (id ${coin.id}), ${what}${info.data?.coingecko_coin_id === coin.id ? ", and GeckoTerminal's mapping agrees" : ""}.`,
      "This confirms identity only: it is the token Coingecko lists at this address. It says nothing about whether the token is a good one.",
      gtLine,
    ];
    if (powerLine) lines.push(powerLine);
    return {
      mint, verdict: "real", checked: true,
      headline: `Matches Coingecko's listing: ${name ?? "this token"}${symbol && symbol.toLowerCase() !== (name ?? "").toLowerCase() ? ` (${symbol})` : ""}${facts.issuer ? ` by ${facts.issuer}` : ""}, the address Coingecko lists for it`,
      detail: lines,
      sources, facts,
    };
  }

  // 3. A token exists but we can't vouch for it. Say exactly what we saw.
  const lookalike = symbol && KNOWN_SYMBOLS.has(symbol.toUpperCase()) && !listedHere;
  const detail = [
    info.data || coin ? `It calls itself "${name}" (${symbol}), but a name costs nothing to copy.` : "There is little market data for it.",
    cgUnanswered(listing.error)
      ? "Coingecko's contract listing did not answer just now, so its identity is not checked."
      : cgId
      ? listedHere
        ? `Coingecko lists ${cgId} at this address, but it isn't a tokenized asset, a stablecoin or a ranked coin, so we don't vouch for it.`
        : `Its Coingecko listing (${cgId}) does not carry this address.`
      : "Coingecko has no listing for it.",
    gtLine,
  ];
  if (powerLine) detail.push(powerLine);
  detail.push("Keepsake would never put this in a gift.");
  return {
    mint, verdict: "unknown", checked: !cgUnanswered(listing.error), reason: cgUnanswered(listing.error) ? listing.error : undefined,
    headline: cgUnanswered(listing.error) ? "Not checked: Coingecko's listing for this address did not answer, so nothing is claimed about it" : lookalike ? `Look-alike: it uses the name ${symbol}, but this isn't the address Coingecko lists for ${symbol}` : "Not a token we can vouch for: Coingecko doesn't list it as a known asset",
    detail, sources, facts,
  };
}
