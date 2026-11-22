// Sends messages through the real UI and prints the band's log (raw answers, checks, where each ran).
// Usage: node scripts/try-message.mjs "@gus more hi-hats" ["@producer make it a song" ...]
import { chromium } from "playwright";
const msgs = process.argv.slice(2);
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text().replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<uuid>")));
await page.goto("http://localhost:5419/");
for (const m of msgs) {
  const before = await page.locator(".thread .msg:not(.me)").count();
  await page.evaluate((t) => window.bandChat.send(t), m);
  await page.waitForFunction(() => !document.querySelector(".typing"), null, { timeout: 120000 });
  console.log(`> ${m}`);
  const texts = await page.locator(".thread .msg:not(.me)").evaluateAll((els, n) => els.slice(n).map((e) => e.innerText.replace(/\s+/g, " ")), before);
  for (const t of texts) console.log(`  ${t}`);
}
const log = await page.evaluate(() => window.bandLog);
console.log(JSON.stringify(log.map(({ raw, ...rest }) => ({ ...rest, rawChars: raw?.length })), null, 1));
console.log("errors:", errors);
await browser.close();
