// Renders docs/architecture.html to PNG at the sizes the README, gallery and video use.
// Usage: node scripts/render-diagram.mjs
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
// The frame is 1600x1000. Larger sizes scale it to fit and keep the product background around it.
const sizes = [
  ["docs/architecture.png", 1600, 1000],
  ["docs/architecture-1800x1200.png", 1800, 1200],
  ["docs/architecture-1920x1080.png", 1920, 1080],
];
const browser = await chromium.launch();
for (const [out, w, h] of sizes) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL("docs/architecture.html").href);
  await page.evaluate(([w, h]) => {
    const f = document.querySelector(".frame");
    const k = Math.min(w / 1600, h / 1000);
    document.body.style.cssText = `width:${w}px;height:${h}px;display:grid;place-items:center;overflow:hidden`;
    f.style.transform = `scale(${k})`;
  }, [w, h]);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out });
  await page.close();
}
await browser.close();
console.log("rendered", sizes.map((s) => s[0]).join(", "));
