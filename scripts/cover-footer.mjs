// Redraws the dark footer strip of docs/cover.png so its test count comes from docs/counts.json
// (run `node scripts/counts.mjs` first). The artwork above the strip is left as it is.
// Run: node scripts/cover-footer.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const counts = JSON.parse(readFileSync(join(root, "docs/counts.json"), "utf8"));
const cover = readFileSync(join(root, "docs/cover.png")).toString("base64");
const font = readFileSync(join(root, "scripts/fonts/figtree-latin.woff2")).toString("base64");

const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Figtree;font-weight:300 900;src:url(data:font/woff2;base64,${font}) format("woff2")}
html,body{margin:0;width:1800px;height:1000px;position:relative;overflow:hidden}
img{position:absolute;inset:0}
.strip{position:absolute;left:0;right:0;top:914px;bottom:0;background:rgb(15,18,34);color:#fff;font:600 24px/1 Figtree,sans-serif;display:flex;align-items:center;padding:0 110px;gap:46px}
.strip .r{margin-left:auto;font-weight:500}
</style><img src="data:image/png;base64,${cover}">
<div class="strip"><span>Devnet practice gifts</span><span>Mainnet reads only</span><span>Escrow program: ${counts.program.tests} tests</span><span class="r">keepsake-seven-nu.vercel.app</span></div>`;

// Set CHROMIUM_PATH if Playwright's own browser is not installed for this version.
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1800, height: 1000 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
writeFileSync(join(root, "docs/cover.png"), await page.screenshot({ type: "png" }));
await browser.close();
console.log(`cover footer redrawn: ${counts.program.tests} program tests`);
