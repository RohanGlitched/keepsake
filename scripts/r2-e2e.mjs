import { chromium } from "playwright";
const base = process.argv[2] || "http://localhost:3103";
const b = await chromium.launch({ executablePath: process.env.LOCALAPPDATA + "/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-win64/chrome-headless-shell.exe" });
const s = await b.newContext({ viewport: { width: 390, height: 844 } });
const pg = await s.newPage();
await pg.goto(base + "/send?basket=gold", { waitUntil: "domcontentloaded" });
await pg.waitForSelector("text=What would you like to give?");
await pg.waitForTimeout(2500);
await pg.click("button:has-text('Continue')");
await pg.fill("#nm", "Meera");
await pg.waitForTimeout(2500);
await pg.click("button:has-text('Continue')");
await pg.fill("#msg", "Happy first year, Meera. Love, Priya.");
await pg.fill("#from", "Priya");
await pg.click("button:has-text('Continue')"); await pg.click("button:has-text('Continue')");
await pg.click("button:has-text('Wrap the gift')");
await pg.waitForSelector("text=Wrapped.", { timeout: 60000 });
const link = await pg.evaluate(() => document.querySelector(".fl-linkbox code")?.textContent);
console.log(link);
await pg.screenshot({ path: "shots/r2/send-done-390.png" });
for (const [w, h, tag] of [[390, 844, "390"]]) {
  const c = await b.newContext({ viewport: { width: w, height: h } });
  const g = await c.newPage();
  await g.goto(link, { waitUntil: "domcontentloaded" });
  await g.waitForSelector("text=Open your gift", { timeout: 40000 });
  await g.waitForTimeout(1500);
  await g.screenshot({ path: `shots/r2/real-sealed-${tag}.png` });
  await g.click("button:has-text('Open your gift')");
  await g.waitForTimeout(500); await g.screenshot({ path: `shots/r2/real-mid-${tag}-a.png` });
  await g.waitForTimeout(900); await g.screenshot({ path: `shots/r2/real-mid-${tag}-b.png` });
  await g.waitForSelector("text=Just given", { timeout: 30000 });
  await g.waitForTimeout(800);
  await g.screenshot({ path: `shots/r2/real-opened-${tag}.png`, fullPage: true });
  const keep = g.locator("button:has-text('Keep it on this phone')");
  if (await keep.count()) { await keep.click(); await g.waitForSelector("text=Kept in a wallet", { timeout: 30000 }); console.log(tag, "kept"); }
  console.log(tag, "ok", await g.evaluate(() => document.activeElement?.textContent));
  await c.close();
}
await b.close();
