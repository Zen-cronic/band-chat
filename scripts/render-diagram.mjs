// Renders docs/architecture.html to PNG at the sizes the README, gallery and video use.
// Usage: node scripts/render-diagram.mjs
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
const sizes = [
  ["docs/architecture.png", 1600, 1000],
];
const browser = await chromium.launch();
for (const [out, w, h] of sizes) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL("docs/architecture.html").href);
  await page.screenshot({ path: out });
  await page.close();
}
await browser.close();
console.log("rendered", sizes.map((s) => s[0]).join(", "));
