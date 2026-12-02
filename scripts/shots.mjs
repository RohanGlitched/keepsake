// Screenshots of the key screens at 1440 and 390 px, light and dark. Output: shots/ (gitignored).
// Usage: node scripts/shots.mjs [baseUrl] [only-name,...]
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const base = process.argv[2] || "http://localhost:3103";
const only = process.argv[3]?.split(",");
const out = path.resolve("shots");
fs.mkdirSync(out, { recursive: true });

const POT = process.env.SHOT_POT || "priya-arjun-vxam";
const RECEIPT = process.env.SHOT_RECEIPT || "2e1b15512f16a0815cec6ba7579669c9bef87415886a678f39a79c21baff1156";
const pages = [
  { name: "landing", url: "/" },
  { name: "send", url: "/send" },
  { name: "gift-closed", url: "/g/sample" },
  { name: "gift-opened", url: "/g/sample", untie: true },
  { name: "pot", url: `/pot/${POT}` },
  { name: "docs", url: "/docs" },
  { name: "card", url: "/card/sample" },
  { name: "pricing", url: "/pricing" },
  { name: "receipt", url: `/r/${RECEIPT}` },
  { name: "me", url: "/me" },
].filter((p) => !only || only.includes(p.name));

const sizes = [{ w: 1440, h: 900, tag: "1440" }, { w: 390, h: 844, tag: "390" }].filter((s) => !process.env.SHOT_SIZES || process.env.SHOT_SIZES.split(",").includes(s.tag));
const themes = (process.env.SHOT_THEMES || "light,dark").split(",");
const report = [];
const started = Date.now();

// Reuse an already-installed Chromium if the pinned one is missing (no download).
const local = process.env.SHOT_CHROME || (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "ms-playwright", "chromium_headless_shell-1187", "chrome-win", "headless_shell.exe") : null);
const browser = await chromium.launch(local && fs.existsSync(local) && !process.env.PW_DEFAULT ? { executablePath: local } : {});
try {
  for (const theme of themes) {
    for (const s of sizes) {
      const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, colorScheme: theme, deviceScaleFactor: 1, isMobile: s.w < 500, hasTouch: s.w < 500 });
      const page = await ctx.newPage();
      for (const p of pages) {
        if (Date.now() - started > 9 * 60_000) { report.push({ page: p.name, skipped: "time cap" }); continue; }
        const file = path.join(out, `${p.name}-${s.tag}-${theme}.png`);
        try {
          await page.goto(base + p.url, { waitUntil: "networkidle", timeout: 60_000 });
          if (p.untie) {
            await page.getByRole("button", { name: "Open your gift" }).first().click();
            await page.waitForTimeout(2600);
          }
          await page.waitForTimeout(400);
          const m = await page.evaluate((w) => ({ sw: document.documentElement.scrollWidth, iw: w, h: document.documentElement.scrollHeight }), s.w);
          // Find elements wider than the viewport, for the 390 px check.
          const wide = m.sw > m.iw ? await page.evaluate((iw) => {

            return Array.from(document.querySelectorAll("body *")).filter((el) => el.getBoundingClientRect().right > iw + 1).slice(0, 5).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}:${Math.round(el.getBoundingClientRect().width)}`);
          }, s.w) : [];
          await page.screenshot({ path: file, fullPage: true });
          report.push({ page: p.name, size: s.tag, theme, height: m.h, overflow: m.sw > m.iw ? m.sw - m.iw : 0, wide });
        } catch (e) {
          report.push({ page: p.name, size: s.tag, theme, error: String(e).slice(0, 160) });
        }
      }
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 1));
for (const r of report) console.log(JSON.stringify(r));
