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

// Every web surface that gives the offline line, in tagline C's words ("even offline in Chrome"). A later tagline
// change is one pass over this list. The phone builds drop the line.
const TAGLINE_SPOTS: [file: string, text: string][] = [
  ["src/main.ts", `"They play what you ask, even offline in Chrome."`],
  ["index.html", `<meta name="description" content="A music app where you text an AI band what to play, on the web, Android and iPhone. They change their parts as you type, even offline in Chrome, and the cloud turns your loop into a song." />`],
  ["README.md", "\nA music app where you text an AI band what to play, on the web, Android and iPhone. They change their parts as you type, even offline in Chrome, and the cloud turns your loop into a song.\n"],
  ["landing/src/index.html", `<meta name="description" content="A music app where you text an AI band what to play, on the web, Android and iPhone. They change their parts as you type, even offline in Chrome, and the cloud turns your loop into a song." />`],
  ["landing/src/index.html", `<p class="lead">On the web, Android and iPhone. They change their parts as you type, even offline in Chrome, and the cloud turns your loop into a song.</p>`],
  ["landing/src/index.html", `<span>Offline in Chrome, the band still reads your messages and plays. Only the song waits.</span>`],
  ["landing/src/index.html", `<p>A music app where you text an AI band what to play, on the web, Android and iPhone. They change their parts as you type, even offline in Chrome, and the cloud turns your loop into a song.</p>`],
];

test("every web surface gives the offline line in tagline C's words, and none still says \"even with no signal\"", () => {
  for (const [file, text] of TAGLINE_SPOTS) assert.ok(readFileSync(file, "utf8").includes(text), `${file} no longer says: ${text}`);
  for (const file of new Set(TAGLINE_SPOTS.map(([f]) => f))) {
    assert.ok(!/even with no signal/i.test(readFileSync(file, "utf8")), `${file} still says "even with no signal"`);
  }
});

test("the About page ships no placeholder: the maker section appears only with the maker's own line", () => {
  const page = readFileSync("landing/src/index.html", "utf8");
  assert.ok(!/PLACEHOLDER/i.test(page));
  assert.ok(page.includes("{{MAKER}}"));
  assert.match(readFileSync("landing/build.mjs", "utf8"), /MAKER: MAKER_LINE\s*\?/);
});

test("the About page's privacy line says where messages and songs go in each mode", () => {
  const lead = readFileSync("landing/src/index.html", "utf8").match(/<h2>What's sent and stored<\/h2>\s*<p class="lead">([^<]*)<\/p>/)?.[1] ?? "";
  assert.match(lead, /in the cloud when it doesn't/);
  assert.match(lead, /In Auto, a song request sends the band's notes and your request to the cloud/);
  assert.match(lead, /with “This computer only”, nothing is sent/);
});

test("the app page's description still has the offline clause the phone builds drop", () => {
  const clause = "They change their parts as you type, even offline in Chrome, and the cloud turns your loop into a song.";
  assert.ok(readFileSync("index.html", "utf8").includes(clause));
  for (const config of ["vite.ios.config.ts", "vite.android.config.ts"]) assert.ok(readFileSync(config, "utf8").includes(clause), config);
});

test("the web hero uses the tagline's words, and no judge-facing copy says \"tiny band\"", () => {
  assert.ok(main.includes(`h("span", {}, "Text an AI band "), h("span", {}, "what to play.")`));
  for (const file of ["src/main.ts", "index.html", "README.md", "landing/src/index.html", "package.json"]) {
    assert.ok(!/tiny band/i.test(readFileSync(file, "utf8")), `${file} still says "tiny band"`);
  }
});
