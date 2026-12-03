// Keyless judge path: runs the app on recorded real Coingecko responses, so no API key or env file is needed.
//   npm ci && npm run demo          (then open http://localhost:3103)
// Pages, prices, charts, the pick, receipts-on-screen and the fake-token guard work; sending a gift needs the relayer and is off.
import { spawn } from "node:child_process";
const child = spawn(process.platform === "win32" ? "npx.cmd" : "npx", ["next", "dev", "-p", "3103"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, DEMO_FIXTURES: "1" },
});
child.on("exit", (c) => process.exit(c ?? 0));
