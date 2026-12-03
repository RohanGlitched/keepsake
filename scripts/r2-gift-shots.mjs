// Gift ceremony screenshots: sealed, mid-animation frames, opened. Usage: node scripts/r2-gift-shots.mjs [baseUrl] [path]
import { chromium } from "playwright";
import fs from "node:fs";
const base = process.argv[2] || "http://localhost:3103";
const path = process.argv[3] || "/g/sample";
fs.mkdirSync("shots/r2", { recursive: true });
const b = await chromium.launch({ executablePath: process.env.LOCALAPPDATA + "/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-win64/chrome-headless-shell.exe" });
for (const [w, h, tag] of [[390, 844, "390"], [1440, 900, "1440"]]) {
  for (const scheme of ["light", "dark"]) {
    if (tag === "1440" && scheme === "dark") continue;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    await pg.goto(base + path, { waitUntil: "domcontentloaded" });
    await pg.waitForSelector("text=Open your gift", { timeout: 30000 });
    await pg.waitForTimeout(600);
    await pg.screenshot({ path: `shots/r2/gift-sealed-${tag}-${scheme}.png`, fullPage: tag === "1440" ? false : false });
    if (scheme === "light") {
      await pg.click("text=Open your gift");
      for (const t of [350, 700]) { await pg.waitForTimeout(t === 350 ? 350 : 350); await pg.screenshot({ path: `shots/r2/gift-mid-${tag}-t${t}.png` }); }
      await pg.waitForTimeout(700);
      await pg.screenshot({ path: `shots/r2/gift-mid-${tag}-t1400.png` });
      await pg.waitForTimeout(1800);
    } else {
      await pg.click("text=Open your gift");
      await pg.waitForTimeout(3600);
    }
    await pg.screenshot({ path: `shots/r2/gift-opened-${tag}-${scheme}.png`, fullPage: true });
    await ctx.close();
  }
}
await b.close();
