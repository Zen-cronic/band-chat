// Design captures with no model calls: replies and songs come from the dev-only fixtures (window.bandDev),
// which go through the app's real render functions; code still writes and checks every note.
// Usage: node scripts/capture-design.mjs <out-dir>   (dev server on http://localhost:5419)
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const out = process.argv[2] ?? ".codex/design-captures/latest";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
async function page(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await p.goto(process.env.BASE ?? "http://localhost:5419/");
  await p.waitForFunction(() => window.bandDev && document.fonts.status === "loaded");
  await p.evaluate(() => window.bandDev.setStatus("available"));
  await p.waitForTimeout(400);
  return { ctx, p };
}
for (const [w, h] of [[1440, 900], [390, 844]]) {
  let { ctx, p } = await page(w, h);
  await p.screenshot({ path: `${out}/${w}-1-first-load.png` });
  if (w === 390) await p.screenshot({ path: `${out}/${w}-1-first-load-full.png`, fullPage: true });
  await p.getByRole("button", { name: "Play", exact: true }).click();
  await p.waitForTimeout(600);
  // A real send removes the welcome messages. The fixture doesn't send, so do the same here.
  await p.evaluate(() => {
    document.body.classList.remove("fresh");
    document.querySelectorAll(".msg.welcome").forEach((el) => el.remove());
  });
  await p.evaluate(() => window.bandDev.reply("@gus bouncier", "drums", { density: 1, swing: 1, mood: "happy" }, "on_device", 1480));
  await p.waitForTimeout(900);
  await p.screenshot({ path: `${out}/${w}-2-member-reply.png` });
  await p.evaluate(() => window.bandDev.song());
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${out}/${w}-3-song-card.png` });
  await p.evaluate(() => window.bandDev.typing("producer"));
  await p.evaluate(() => {
    const line = [...document.querySelectorAll(".typing-row span")].at(-1);
    if (line) line.textContent = "The Producer is busy, trying again in 12 s";
  });
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/${w}-4-producer-busy.png` });
  await ctx.close();
  ({ ctx, p } = await page(w, h));
  await ctx.setOffline(true);
  await p.evaluate(() => window.dispatchEvent(new Event("offline")));
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${out}/${w}-5-offline.png` });
  await ctx.close();
}
await browser.close();
console.log("saved", out);
