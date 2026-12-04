import type { NextConfig } from "next";
import path from "node:path";

const dev = process.env.NODE_ENV !== "production";
// Gift and card pages carry the claim key in the URL fragment: no referrer, no third-party scripts.
// Sign-in with email or Google runs in Privy's own frames; nothing else third-party is allowed.
const privy = process.env.NEXT_PUBLIC_PRIVY_APP_ID
  ? { frame: " https://auth.privy.io https://oauth.privy.io https://challenges.cloudflare.com https://verify.walletconnect.com https://verify.walletconnect.org", connect: " https://auth.privy.io https://*.rpc.privy.systems wss://relay.walletconnect.com wss://relay.walletconnect.org https://explorer-api.walletconnect.com", script: " https://challenges.cloudflare.com" }
  : { frame: "", connect: "", script: "" };
const giftCsp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}${privy.script}`,
  `frame-src 'self'${privy.frame}`,
  `child-src 'self'${privy.frame}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://coin-images.coingecko.com",
  "font-src 'self'",
  "connect-src 'self' https://api.devnet.solana.com https://api.mainnet-beta.solana.com" + privy.connect + (dev ? " ws: wss:" : ""),
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const config: NextConfig = {
  turbopack: { root: path.resolve(__dirname) },
  poweredByHeader: false,
  // The share cards read their fonts from disk, so make sure the files ship with those routes.
  outputFileTracingIncludes: { "/api/og": ["./lib/fonts/**"], "/opengraph-image": ["./lib/fonts/**"] },
  images: { remotePatterns: [{ protocol: "https", hostname: "coin-images.coingecko.com" }] },
  async headers() {
    const strict = [
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "Content-Security-Policy", value: giftCsp },
      { key: "X-Content-Type-Options", value: "nosniff" },
    ];
    return [
      { source: "/g/:path*", headers: strict },
      { source: "/card/:path*", headers: strict },
      { source: "/pot/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
      // Solana Actions: a backstop so a platform error or 404 still carries CORS (the routes set the full header set themselves)
      { source: "/actions.json", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
      { source: "/api/actions/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }, { key: "Access-Control-Allow-Methods", value: "GET,POST,PUT,OPTIONS" }, { key: "Access-Control-Allow-Headers", value: "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids" }, { key: "Access-Control-Expose-Headers", value: "X-Action-Version, X-Blockchain-Ids" }] },
      // Every other page: the same policy (Privy's sign-in frames stay allowed; nothing else third-party) with frame-ancestors 'none'.
      // /api answers JSON and carries no page, so it keeps only the basic headers.
      { source: "/:path((?!g/|card/|pot/|api/).*)", headers: [{ key: "Content-Security-Policy", value: giftCsp }, { key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }] },
      { source: "/api/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }] },
      { source: "/pot/:path*", headers: [{ key: "Content-Security-Policy", value: giftCsp }] },
    ];
  },
};

export default config;
