// Builds the static landing page into landing/public/.
// The band members and the Producer are the app's own SVGs (src/ui/characters.ts), and every step grid on the
// page is real output of the app's composer (src/music/compose.ts) for the messages shown. Nothing is drawn by hand.
//
// Run: node landing/build.mjs [--out <dir>]   (Node 22.18 or newer; it imports the app's TypeScript directly)
// The app's `npm run build` runs it first with --out dist (it empties that folder), so the page ships at the site
// root and the app is built into dist/app after it.

import { readFile, writeFile, mkdir, cp, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, "..", "src");
const outArg = process.argv.indexOf("--out");
const out = outArg > 0 ? path.resolve(process.argv[outArg + 1]) : path.join(here, "public");

// Links. The page lives at BASE (the site root) on the same site as the app, and every link between them is a path,
// so the site works unchanged on any domain. APP_URL is where "Try it" goes: the app at /app/.
// SITE_URL is the one absolute address (used for the page's canonical link); change it when a custom domain is added.
const BASE = process.env.BANDCHAT_LANDING_BASE ?? "/";
const APP_URL = process.env.BANDCHAT_APP_URL ?? "/app/";
const SITE_URL = process.env.BANDCHAT_SITE_URL ?? "https://bandchat-hybrid-2026.web.app";
const REPO_URL = process.env.BANDCHAT_REPO_URL ?? "https://github.com/Zen-cronic/band-chat";

const { figureSvg, characterSvg, producerSvg } = await import(path.join(src, "ui/characters.ts"));
const { compose, NO_EDIT, seedFrom } = await import(path.join(src, "music/compose.ts"));
const { SEED_PARTS, SEED_KEY, SEED_TEMPO, LOOP_BARS } = await import(path.join(src, "music/seed.ts"));
const { describeChange } = await import(path.join(src, "music/analysis.ts"));
const { replyFor, editWords } = await import(path.join(src, "chat-words.ts"));
const { midiFileName } = await import(path.join(src, "music/midi.ts"));
const { LENGTH_STEPS, STEPS_PER_BAR } = await import(path.join(src, "music/theory.ts"));

// The maker's line, in the maker's own words. Until there is one, the page has no maker section at all: no placeholder
// text ever ships. Set it to the exact sentence the maker supplies.
const MAKER_LINE = "";
const escapeHtml = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const BAND = [
  { id: "drums", name: "Gus", role: "Drums" },
  { id: "bass", name: "Nell", role: "Bass" },
  { id: "keys", name: "Otis", role: "Keys" },
  { id: "lead", name: "Wren", role: "Melody" },
];

// The hero message and its reading are a recorded on-device answer from the test run
// (eval/edit-requests/results/2026-11-22-on-device.json, case scene-01: Gemini Nano in Chrome, 1512 ms).
// Code writes the notes from that reading exactly as the app does (band.apply), and the reply line and chips
// come from the app's own chat-words.ts.
const MESSAGE = "@gus play it like it's 5pm friday and the whole office is heading out";
const EDIT = { ...NO_EDIT, member: "drums", reply: "", density: 2, register: -1, swing: 1, brightness: 1, mood: "happy" };
const SECONDS = (1512 / 1000).toFixed(1);
const others = { ...SEED_PARTS };
delete others.drums;
const take = (n) => compose(SEED_PARTS.drums, EDIT, { key: SEED_KEY, others, seed: seedFrom(`${MESSAGE}:drums`, n) });
const take1 = take(1);
const take2 = take(2);
if (take1.changes.length || take2.changes.length) throw new Error("the checker had to fix the composed part");
const REPLY = replyFor(EDIT);
const WORDS = editWords(EDIT);
const X = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" /><path d="M5.5 5.5l5 5m0-5l-5 5" /></svg>`;
const chip = (w, extra = "") => (w.startsWith("Mood:") ? `<span class="chip">${w}</span>` : `<span class="chip on ${extra}">${w} ${X}</span>`);
// The undo tile takes back the one move the message didn't ask for (lower).
const UNDO = WORDS.filter((w) => ["Much busier", "Lower", "Mood: happy"].includes(w)).map((w) => chip(w, w === "Lower" ? "struck" : "")).join("");
const CHANGE = describeChange(SEED_PARTS.drums, take1.part).join(". ");

// A part as 32 cells (two bars): "on" where a note starts, "hold" while it rings, "loud" for accents.
function cells(part) {
  const total = STEPS_PER_BAR * LOOP_BARS;
  const row = Array.from({ length: total }, () => "");
  for (let rep = 0; rep < LOOP_BARS / part.bars; rep++) {
    for (const s of part.steps) {
      const at = s.index + rep * part.bars * STEPS_PER_BAR;
      const len = part.instrument === "drums" ? 1 : LENGTH_STEPS[s.length];
      for (let k = 1; k < len && at + k < total; k++) if (!row[at + k]) row[at + k] = "hold";
      row[at] = s.velocity === "loud" ? "on loud" : "on";
    }
  }
  return row;
}

const strip = (part, extra = "") =>
  `<span class="strip ${extra}" aria-hidden="true">${cells(part)
    .map((c, i) => `<i class="${[c, i % 4 === 0 ? "beat" : ""].filter(Boolean).join(" ")}"></i>`)
    .join("")}</span>`;

// The song the Producer planned in the app's song fixture, and its length at the seed tempo.
const SONG = {
  title: "Rainy walk to school",
  reply: "Soft keys first, the whole band in the middle, then drums and bass to walk you home.",
  sections: [
    { name: "Intro", bars: 4, energy: "low", who: ["keys"] },
    { name: "Verse", bars: 8, energy: "medium", who: ["drums", "bass", "keys"] },
    { name: "Chorus", bars: 8, energy: "high", who: ["drums", "bass", "keys", "lead"] },
    { name: "Verse", bars: 4, energy: "medium", who: ["drums", "bass", "lead"] },
    { name: "Outro", bars: 4, energy: "low", who: ["drums", "bass"] },
  ],
};
const songBars = SONG.sections.reduce((a, s) => a + s.bars, 0);
const songSeconds = Math.round((songBars * 4 * 60) / SEED_TEMPO);

const timeline = SONG.sections
  .map(
    (s) =>
      `<li class="sec e-${s.energy}" style="--bars:${s.bars}"><span class="sec-who">${s.who
        .map((id) => `<span class="head st-idle">${characterSvg(id, BAND.find((m) => m.id === id).name)}</span>`)
        .join("")}</span><span class="sec-bar"></span><span class="sec-name">${s.name}</span></li>`,
  )
  .join("");

const lanes = (mode) =>
  BAND.map((m) => {
    const name = `<span class="lane-name"><b>${m.name}</b> ${m.role}</span>`;
    if (m.id === "drums" && mode === "hero")
      return `<div class="lane lane-drums">${name}<span class="swap">${strip(SEED_PARTS.drums, "before")}${strip(take1.part, "after")}</span></div>`;
    return `<div class="lane">${name}${strip(SEED_PARTS[m.id])}</div>`;
  }).join("");

const stage = BAND.map(
  (m, i) => `<figure class="fig st-idle f-${m.id}" style="--i:${i}">${figureSvg(m.id, `${m.name}, ${m.role.toLowerCase()}`)}<figcaption><b>${m.name}</b> ${m.role}</figcaption></figure>`,
).join("");

const heads = BAND.map((m) => `<span class="head st-happy">${characterSvg(m.id, m.name)}</span>`).join("");

// A small piano roll of the loop (bass, keys and melody), for the MIDI tile.
function roll() {
  const parts = ["bass", "keys", "lead"].map((id) => SEED_PARTS[id]);
  const pitches = parts.flatMap((p) => p.steps.map((s) => s.pitch));
  const lo = Math.min(...pitches) - 1;
  const hi = Math.max(...pitches) + 1;
  const W = 320;
  const H = 120;
  const step = W / (STEPS_PER_BAR * LOOP_BARS);
  const row = H / (hi - lo);
  const notes = parts
    .flatMap((p) =>
      p.steps.map((s) => {
        const x = (s.index * step).toFixed(1);
        const w = Math.max(step * LENGTH_STEPS[s.length] - 2, 4).toFixed(1);
        const y = ((hi - s.pitch) * row - row / 2).toFixed(1);
        return `<rect class="n-${p.instrument}" x="${x}" y="${y}" width="${w}" height="${Math.max(row, 5).toFixed(1)}" rx="2" />`;
      }),
    )
    .join("");
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${notes}</svg>`;
}

const replace = {
  BASE,
  APP_URL,
  CANONICAL: `${SITE_URL}${BASE}`,
  REPO_URL,
  EVAL_URL: `${REPO_URL}/tree/main/eval/edit-requests`,
  MEASURE_URL: `${REPO_URL}#how-we-measured-it`,
  LICENSE_URL: `${REPO_URL}/blob/main/LICENSE`,
  STAGE: stage,
  HEADS: heads,
  GUS_HEAD: `<span class="head avatar">${characterSvg("drums", "Gus")}</span>`,
  GUS_HEAD_THINK: characterSvg("drums", "Gus"),
  MAKER: MAKER_LINE
    ? `      <section class="maker" aria-label="From the maker">
        <div class="wrap">
          <div class="maker-row">
            <span class="maker-head" aria-hidden="true"><span class="st-happy">${characterSvg("lead", "Wren")}</span></span>
            <blockquote class="maker-line">${escapeHtml(MAKER_LINE)}</blockquote>
          </div>
        </div>
      </section>
`
    : "",
  ROLL: roll(),
  PRODUCER: producerSvg(),
  HERO_MSG: `<span class="at">@gus</span> ${MESSAGE.replace(/^@gus /, "")}`,
  HERO_CHIPS: WORDS.map((w) => chip(w)).join(""),
  UNDO_CHIPS: UNDO,
  SECONDS,
  REPLY,
  CHANGE,
  HERO_LANES: lanes("hero"),
  TAKE1: strip(take1.part),
  TAKE2: strip(take2.part),
  TIMELINE: timeline,
  SONG_TITLE: SONG.title,
  SONG_REPLY: SONG.reply,
  SONG_SECONDS: String(songSeconds),
  MIDI_NAME: midiFileName(SONG.title),
  CELLS_MODEL: Array.from({ length: 50 }, (_, i) => `<i class="${i < 43 ? "hit" : ""}"></i>`).join(""),
  CELLS_WORDS: Array.from({ length: 50 }, (_, i) => `<i class="${i < 14 ? "hit" : ""}"></i>`).join(""),
};

function fill(html) {
  return html.replace(/\{\{([A-Z0-9_]+)\}\}/g, (m, key) => {
    if (!(key in replace)) throw new Error(`unknown placeholder ${m}`);
    return replace[key];
  });
}

await rm(out, { recursive: true, force: true });
await mkdir(path.join(out, "privacy"), { recursive: true });
await writeFile(path.join(out, "index.html"), fill(await readFile(path.join(here, "src", "index.html"), "utf8")));
await writeFile(path.join(out, "privacy", "index.html"), fill(await readFile(path.join(here, "src", "privacy.html"), "utf8")));
for (const file of ["landing.css", "landing.js"]) await cp(path.join(here, "src", file), path.join(out, file));
await cp(path.join(here, "fonts"), path.join(out, "fonts"), { recursive: true });
await cp(path.join(here, "src", "favicon.svg"), path.join(out, "favicon.svg"));

console.log(`built ${path.relative(process.cwd(), out)}: reply "${REPLY}", change "${CHANGE}", song ${songSeconds} s, app ${APP_URL}`);
