// Words a first-time visitor reads, per screen region, at 1440 wide. Uses the dev fixtures (no model calls).
// Usage: node scripts/word-count.mjs [label]
import { chromium } from "playwright";
const label = process.argv[2] ?? "now";
const browser = await chromium.launch({ args: ["--mute-audio"] });
const count = (p) =>
  p.evaluate(() => {
    const words = (el) => (el ? el.innerText.split(/\s+/).filter((w) => /[A-Za-z0-9@]/.test(w)).length : 0);
    const vis = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null || e.getClientRects().length);
    const sum = (sel) => vis(sel).reduce((n, e) => n + words(e), 0);
    return { header: sum("header"), stage: sum(".stage"), chat: sum(".chat"), footer: sum("footer, .foot"), total: words(document.body) };
  });
const out = {};
for (const state of ["first-load", "offline", "try-popover", "after-reply", "song"]) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(process.env.BASE ?? "http://localhost:5419/");
  await p.waitForFunction(() => window.bandDev);
  await p.evaluate(() => window.bandDev.setStatus("available"));
  if (state === "offline") {
    await ctx.setOffline(true);
    await p.evaluate(() => window.dispatchEvent(new Event("offline")));
  }
  if (state === "try-popover") await p.getByRole("button", { name: "Try it in 3 messages" }).first().click().catch(() => {});
  if (state === "after-reply" || state === "song") {
    await p.evaluate(() => {
      document.body.classList.remove("fresh");
      document.querySelectorAll(".msg.welcome").forEach((el) => el.remove());
      window.bandDev.reply("@gus bouncier", "drums", { density: 1, swing: 1, mood: "happy" }, "on_device", 1480);
    });
  }
  if (state === "song") await p.evaluate(() => window.bandDev.song());
  await p.waitForTimeout(400);
  out[state] = await count(p);
  await ctx.close();
}
await browser.close();
console.log(label, JSON.stringify(out));
