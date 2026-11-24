// The phone builds rewrite copy that is only true in Chrome on a computer. These run the same replacements the
// Android and iPhone builds run, on today's source, so a hero-line change shows up here before a phone build.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyCopy as androidCopy } from "../vite.android.config.ts";
import { applyCopy as iosCopy } from "../vite.ios.config.ts";

const main = readFileSync("src/main.ts", "utf8");
const heroSub = (code: string) => code.match(/class: "hero-sub" \}, "([^"]*)"/)?.[1];

test("the web hero says offline works in Chrome", () => {
  assert.equal(heroSub(main), "They play what you ask, even offline in Chrome.");
});

test("the phone hero drops the offline line on Android and iPhone", () => {
  for (const out of [androidCopy("src/main.ts", main), iosCopy("src/main.ts", main)]) {
    assert.equal(heroSub(out), "They play what you ask.");
    assert.ok(!out.includes("offline in Chrome"));
  }
});

test("negative control: a hero the guard doesn't know fails the iPhone build", () => {
  const changed = main.replace("even offline in Chrome.", "even offline anywhere.");
  assert.throws(() => iosCopy("src/main.ts", changed), /ios copy: expected 1/);
});
