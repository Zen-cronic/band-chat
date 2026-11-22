// Step 1 check: every member's loop plays from one clock, in key and at tempo.
import { chromium } from "playwright";
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(e.message));
const samples = { ok: 0, failed: 0 };
page.on("response", (r) => r.url().endsWith(".mp3") && (r.status() < 400 ? samples.ok++ : samples.failed++));
await page.goto("http://localhost:5419/");
await page.evaluate(() => (globalThis.__bandTrace = []));
await page.getByRole("button", { name: "Play" }).click();
await page.waitForTimeout(6000);
const trace = await page.evaluate(() => globalThis.__bandTrace);
await page.getByRole("button", { name: "Stop" }).click();
const byInst = {};
for (const t of trace) (byInst[t.instrument] ??= []).push(t);
const firstDown = trace.filter((t) => t.step === 0).map((t) => [t.instrument, t.time.toFixed(4)]);
const stepTimes = [...new Map(trace.map((t) => [t.step, t.time])).entries()].sort((a, b) => a[0] - b[0]);
const gaps = stepTimes.slice(1).map(([s, t], k) => (t - stepTimes[k][1]) / (s - stepTimes[k][0]));
const sixteenth = 60 / 92 / 4;
console.log(JSON.stringify({
  noteEventsPerMember: Object.fromEntries(Object.entries(byInst).map(([k, v]) => [k, v.length])),
  downbeatStep0: firstDown,
  stepsCovered: stepTimes.length ? stepTimes[stepTimes.length - 1][0] : 0,
  meanSecondsPerStep: gaps.reduce((a, b) => a + b, 0) / (gaps.length || 1),
  expectedSecondsPerStepAt92: sixteenth,
  maxDrift: Math.max(...gaps.map((g) => Math.abs(g - sixteenth))),
  samplesLoaded: samples,
  errors,
}, null, 2));
await browser.close();
