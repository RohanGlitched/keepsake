// Re-records fixtures/coingecko.json from the live API: npm run record-fixtures (needs COINGECKO_API_KEY in .env.local; about 400 calls).
import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  test: { include: ["scripts/record-fixtures.ts"], environment: "node", testTimeout: 600_000, server: { deps: { inline: [/rpc-websockets/, /@solana\/web3\.js/] } } },
  resolve: { alias: { "@": path.resolve(__dirname, "."), "server-only": path.resolve(__dirname, "tests/server-only-stub.ts") } },
});
