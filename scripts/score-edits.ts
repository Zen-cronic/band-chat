// Scores a saved measurement run. Usage: node scripts/score-edits.ts <label> [--reference <cloud-label>]
// Writes eval/edit-requests/results/<label>.score.json and .md, and prints the summary.
import { readFileSync, writeFileSync } from "node:fs";
import { scoreRun, scoreEdits, summarize, median, percentile, type EditCase, type CaseRun } from "../src/eval/score-edits.ts";
import type { EditRequest } from "../src/ai/intent-prompt.ts";

const dir = "eval/edit-requests";
const label = process.argv[2];
if (!label) throw new Error("usage: node scripts/score-edits.ts <label> [--reference <label>]");
const refIdx = process.argv.indexOf("--reference");
const refLabel = refIdx > 0 ? process.argv[refIdx + 1] : undefined;

const cases: EditCase[] = JSON.parse(readFileSync(`${dir}/cases.json`, "utf8")).cases;
type Saved = { label: string; mode: string; chrome?: string; onDevice?: string; runs: CaseRun[]; baseline: { id: string; edit: EditRequest }[] };
const load = (l: string): Saved => JSON.parse(readFileSync(`${dir}/results/${l}.json`, "utf8"));
const run = load(label);

const model = scoreRun(cases, run.runs);
const byId = new Map(run.baseline.map((b) => [b.id, b.edit]));
const words = scoreEdits(cases, cases.map((c) => byId.get(c.id)!));
const sm = summarize(model);
const sw = summarize(words);
const ms = run.runs.filter((r) => typeof r.ms === "number").map((r) => r.ms!);
const onDevice = run.runs.filter((r) => r.source === "on_device").length;

let ref: ReturnType<typeof summarize> | undefined;
let refMs: number[] = [];
if (refLabel) {
  const r = load(refLabel);
  ref = summarize(scoreRun(cases, r.runs));
  refMs = r.runs.filter((x) => typeof x.ms === "number").map((x) => x.ms!);
}

const bars = [
  { bar: "Valid answers", value: `${sm.valid}/${sm.n}`, pass: sm.valid >= 49, need: ">= 49/50" },
  { bar: "Answered on this computer", value: `${onDevice}/${sm.n}`, pass: onDevice >= 48, need: ">= 48/50" },
  { bar: "Right member and direction", value: `${sm.pass}/${sm.n}`, pass: sm.pass >= 38, need: ">= 38/50" },
  { bar: "Lead over the word list", value: `${sm.pass - sw.pass} (${sm.pass} vs ${sw.pass})`, pass: sm.pass - sw.pass >= 8, need: ">= 8" },
  { bar: "Settings left alone when they should be", value: `${sm.sameMoved}/${sm.sameLabels} moved (${Math.round((100 * sm.sameMoved) / Math.max(1, sm.sameLabels))}%)`, pass: sm.sameMoved <= 0.2 * sm.sameLabels, need: "<= 20% moved" },
  { bar: "Speed", value: `median ${median(ms)} ms, p90 ${percentile(ms, 90)} ms`, pass: median(ms) <= 4000 && percentile(ms, 90) <= 8000, need: "median <= 4,000 ms, p90 <= 8,000 ms" },
];

const groups = Object.keys(sm.byGroup);
const md = [
  `# Edit requests: ${label}`,
  ``,
  `Mode ${run.mode}, Chrome ${run.chrome ?? "?"}, built-in model ${run.onDevice ?? "?"}. ${cases.length} cases.`,
  ``,
  `| Measure | Result | Bar | Pass |`,
  `|---|---|---|---|`,
  ...bars.map((b) => `| ${b.bar} | ${b.value} | ${b.need} | ${b.pass ? "yes" : "no"} |`),
  ``,
  `| Group | Model | Word list${ref ? ` | Cloud reference (${refLabel})` : ""} |`,
  `|---|---|---|${ref ? "---|" : ""}`,
  ...groups.map((g) => `| ${g} (${sm.byGroup[g].n}) | ${sm.byGroup[g].pass} | ${sw.byGroup[g]?.pass ?? 0} |${ref ? ` ${ref.byGroup[g]?.pass ?? 0} |` : ""}`),
  `| all | ${sm.pass} | ${sw.pass} |${ref ? ` ${ref.pass} |` : ""}`,
  ``,
  `Member right: model ${sm.memberRight}, word list ${sw.memberRight}${ref ? `, cloud ${ref.memberRight}` : ""}. Mood right (where a mood was expected): model ${sm.moodRight}/${sm.moodScored}, word list ${sw.moodRight}/${sw.moodScored}${ref ? `, cloud ${ref.moodRight}/${ref.moodScored}` : ""}.`,
  ref ? `Cloud reference speed: median ${median(refMs)} ms, p90 ${percentile(refMs, 90)} ms.` : "",
  ``,
  `## Every case`,
  ``,
  `| Case | Message | Model | Word list |`,
  `|---|---|---|---|`,
  ...cases.map((c, i) => {
    const show = (s: (typeof model)[number]) =>
      s.edit
        ? `${s.pass ? "pass" : "miss"}: ${s.edit.member} d${s.edit.density} r${s.edit.register} s${s.edit.swing} b${s.edit.brightness} ${s.edit.mood}`
        : "no answer";
    return `| ${c.id} | ${c.message.replace(/\|/g, "/")} | ${show(model[i])} | ${show(words[i])} |`;
  }),
].join("\n");

writeFileSync(`${dir}/results/${label}.score.json`, JSON.stringify({ bars, model: sm, words: sw, reference: ref, scores: model }, null, 1));
writeFileSync(`${dir}/results/${label}.score.md`, md);
console.log(md.split("## Every case")[0]);
