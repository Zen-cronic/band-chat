// Real screenshots at 1440 and 390 wide, in Playwright's Chromium.
// That browser has no built-in model, so these replies come from the cloud fallback and say so.
// Usage: node scripts/screens.mjs [label]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const label = process.argv[2] ?? "cloud-fallback";
mkdirSync("screens", { recursive: true });
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
for (const [w, h, msgs] of [
  [1440, 900, ["@nell walk around more", "@producer make it a song"]],
  [390, 844, ["@otis brighter chords"]],
]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  await page.goto("http://localhost:5419/");
  await page.waitForTimeout(800);
  await page.screenshot({ path: `screens/${w}-start.png` });
  for (const m of msgs) {
    await page.evaluate((t) => window.bandChat.send(t), m);
    await page.waitForFunction(() => !document.querySelector(".typing"), null, { timeout: 120000 });
  }
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `screens/${w}-${label}.png` });
  if (w === 390) await page.screenshot({ path: `screens/${w}-${label}-full.png`, fullPage: true });
  await page.close();
}
await browser.close();
console.log("saved screens/");
