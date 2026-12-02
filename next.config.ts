import type { NextConfig } from "next";
import path from "node:path";

const dev = process.env.NODE_ENV !== "production";
// Gift and card pages carry the claim key in the URL fragment: no referrer, no third-party scripts.
const giftCsp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://coin-images.coingecko.com",
  "font-src 'self'",
  "connect-src 'self' https://api.devnet.solana.com https://api.mainnet-beta.solana.com" + (dev ? " ws: wss:" : ""),
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const config: NextConfig = {
  turbopack: { root: path.resolve(__dirname) },
  poweredByHeader: false,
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
      { source: "/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }] },
    ];
  },
};

export default config;
