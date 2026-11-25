// The README's measured numbers, recomputed here from the saved raw answers. Each claim pins the number as stated,
// and the test checks that its FACTS.md row and the README sentences that give it still say it. Change a result,
// a row or one of those sentences and this test fails.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scoreRun, scoreEdits, summarize, median, type EditCase, type CaseRun } from "../src/eval/score-edits.ts";
import { keywordEdit } from "../src/ai/keywords.ts";
import { checkArrangement } from "../src/music/validator.ts";
import { producerCases } from "../src/eval/producer-cases.ts";
import { parseMessage } from "../src/chat-words.ts";

const dir = "eval/edit-requests";
const cases: EditCase[] = JSON.parse(readFileSync(`${dir}/cases.json`, "utf8")).cases;
type Saved = { runs: CaseRun[] };
const load = (label: string): Saved => JSON.parse(readFileSync(`${dir}/results/${label}.json`, "utf8"));
const readme = readFileSync("README.md", "utf8");
const facts = readFileSync("FACTS.md", "utf8");
const n = cases.length;
// Who wrote the messages, as cases.json records it: "independent case-author agent (claude-opus-5-5)".
const writtenBy: string = JSON.parse(readFileSync(`${dir}/cases.json`, "utf8")).writtenBy;
const author = /\(([^)]+)\)/.exec(writtenBy)?.[1] ?? writtenBy;
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const count = <T>(xs: T[], f: (x: T) => unknown) => xs.filter(f).length;

const run = (label: string) => {
  const saved = load(label);
  const scores = scoreRun(cases, saved.runs);
  const ms = saved.runs.filter((r) => typeof r.ms === "number").map((r) => r.ms!);
  return { saved, scores, sum: summarize(scores), median: median(ms) };
};
type Scores = ReturnType<typeof scoreRun>;

const device = run("2026-11-22-on-device");
const cloud = run("2026-11-22-cloud");
const iosV1 = run("2026-11-22-ios-on-device");
const iosV2 = run("2026-11-22-ios-retest");
// The word list is run fresh from today's code, not read from a file.
const words = summarize(scoreEdits(cases, cases.map((c) => keywordEdit(c.message))));
const deviceAnswered = count(device.saved.runs, (r) => r.source === "on_device");
const groupSize = (g: EditCase["group"]) => count(cases, (c) => c.group === g);
const scenes = groupSize("scene");
// On this computer, the word list and the cloud, in the README table's order.
const columns = [device.sum, words, cloud.sum];
const sceneCells = columns.map((s) => `${s.byGroup.scene?.pass ?? 0}/${scenes}`);
const leftAloneCells = columns.map((s) => `${s.sameMoved}/${s.sameLabels}`);

// The cloud got no answer for some messages (rate limit, server error), so it is also compared on the ones both answered.
const cloudStatuses = cloud.saved.runs.filter((r) => !r.raw).map((r) => (JSON.parse(r.error!) as { httpStatus: number }).httpStatus);
const rateLimited = count(cloudStatuses, (s) => s === 429);
const serverErrors = count(cloudStatuses, (s) => s >= 500);
const bothAnswered = new Set(cloud.scores.filter((s) => s.valid).map((s) => s.id));
const onBoth = (group?: string) => count(cases, (c) => bothAnswered.has(c.id) && (!group || c.group === group));
const rightOnBoth = (scores: Scores, group?: string) => count(scores, (s) => bothAnswered.has(s.id) && (!group || s.group === group) && s.pass);
const cloudScenesUnanswered = count(cases, (c) => c.group === "scene" && !bothAnswered.has(c.id));
// The cloud run's answers come from two passes: the first hit the free tier's limit, and a second pass right after
// it answered the rest. The first pass is saved on its own.
const cloudFirstPass = load("2026-11-22-cloud-first-pass");
const firstPassIds = new Set(cloudFirstPass.runs.filter((r) => r.raw).map((r) => r.id));
const firstPassMedian = median(cloudFirstPass.runs.filter((r) => r.raw && typeof r.ms === "number").map((r) => r.ms!));
const cloudAnswers = cloud.saved.runs.filter((r) => r.raw);
const fromSecondPass = count(cloudAnswers, (r) => !firstPassIds.has(r.id));

// The messages whose member the model decides: the app sets the member in code only for "@name ..." and "name: ...",
// so these are the ones the app's own parseMessage finds no name in.
const unnamed = new Set(cases.filter((c) => parseMessage(c.message).target === undefined).map((c) => c.id));
const named = n - unnamed.size;
const memberRightUnnamed = (scores: Scores) => count(scores, (s) => unnamed.has(s.id) && s.memberRight);
const v1Misses = iosV1.scores.filter((s) => !s.memberRight);

// The Producer's on-device half: each saved plan re-checked by today's checker against its own case.
const producerRun: { runs: { id: string; raw?: string; source?: string; ms: number }[] } = JSON.parse(
  readFileSync("eval/producer-device/results/2026-11-24-producer-device.json", "utf8"),
);
const producerCase = new Map(producerCases().map((c) => [c.id, c.input]));
const plans = producerRun.runs.length;
const plansOnDevice = count(producerRun.runs, (r) => r.source === "on_device" && r.raw);
const plansUnchanged = count(producerRun.runs, (r) => {
  const c = producerCase.get(r.id)!;
  return r.source === "on_device" && r.raw && checkArrangement(r.raw, { key: c.key, tempo: c.tempo, loopBars: c.loopBars }).status === "ok";
});
const producerMedian = median(producerRun.runs.map((r) => r.ms));
const sectionCounts = new Set(producerRun.runs.map((r) => (r.raw ? (JSON.parse(r.raw) as { sections?: unknown[] }).sections?.length : undefined)));
const sectionsNote = sectionCounts.size === 1 ? `every one used ${[...sectionCounts][0]} sections` : "the plans don't all have the same number of sections";

interface Claim {
  id: string;
  number: string; // the claim's "Number" cell in FACTS.md, built from the recomputed values
  row?: string[]; // more of that row, where it gives numbers
  notes?: string[]; // FACTS.md text outside the table that gives numbers
  readme: string[]; // the README text that gives the claim
}

const claims: Claim[] = [
  {
    id: "F1",
    number: `${device.sum.pass}/${n}`,
    readme: [
      `**${device.sum.pass} of ${n} messages read right on this computer.**`,
      `turned ${device.sum.pass} of ${n} everyday band messages into the right band member`,
      `The ${device.sum.pass}/${n} was measured on Chrome's default Gemini Nano`,
      `| Right member and direction | **${device.sum.pass}/${n}** | ${words.pass}/${n} | ${cloud.sum.pass}/${n} |`,
    ],
  },
  {
    id: "F2",
    number: `${deviceAnswered}/${n}`,
    readme: [`All ${deviceAnswered} were answered on the device`, `| Answered | ${deviceAnswered}/${n} | ${words.n}/${n} | ${cloud.sum.valid}/${n} |`],
  },
  {
    id: "F3",
    number: secs(device.median),
    readme: [
      `with a median of ${secs(device.median)}`,
      `replies take about ${secs(device.median)}`,
      `this computer's median was ${secs(device.median)}, and the cloud's ${secs(cloud.median)} was measured right after the free tier's rate limit was hit`,
    ],
  },
  { id: "F4", number: `${words.pass}/${n}`, readme: [`a word list scored ${words.pass} of ${n}`] },
  {
    id: "F5",
    number: `${cloud.sum.pass}/${n}`,
    row: [
      `It answered ${cloud.sum.valid}, and all ${cloud.sum.valid} answers were right. The other ${n - cloud.sum.valid} got no answer: ${rateLimited} rate-limit errors and ${serverErrors} server error`,
    ],
    readme: [
      `scored ${cloud.sum.pass} of ${n}: all ${cloud.sum.valid} of its answers were right, and the other ${n - cloud.sum.valid} calls failed (${rateLimited} on the free tier's rate limit, ${serverErrors} on a server error)`,
      `The cloud got no answer for ${n - cloud.sum.valid} messages: ${rateLimited} calls hit the free tier's rate limit and ${serverErrors} got a server error.`,
    ],
  },
  {
    id: "F6",
    number: sceneCells.join(", "),
    row: [`The cloud got no answer for ${cloudScenesUnanswered} scenes and was right on the other ${rightOnBoth(cloud.scores, "scene")}`],
    readme: [`| Everyday scenes | ${sceneCells.join(" | ")} |`],
  },
  {
    id: "F7",
    number: leftAloneCells.join(", "),
    readme: [
      `| Settings moved that should have been left alone | ${leftAloneCells.join(" | ")} |`,
      `It moved ${device.sum.sameMoved} of the ${device.sum.sameLabels} settings that should have been left alone`,
    ],
  },
  {
    id: "F8",
    number: secs(cloud.median),
    row: [
      `${fromSecondPass} of the ${cloud.sum.valid} answers come from a second pass`,
      `The first pass's ${firstPassIds.size} answers had a median of ${secs(firstPassMedian)}`,
    ],
    readme: [
      `| Median time | ${secs(device.median)} | instant | ${secs(cloud.median)} |`,
      `before the limit, the cloud's first ${firstPassIds.size} answers had a median of ${secs(firstPassMedian)}`,
    ],
  },
  {
    id: "F9",
    number: `${iosV1.sum.pass}/${n}, then ${iosV2.sum.pass}/${n}`,
    readme: [
      `right ${iosV1.sum.pass} of ${n} times, then ${iosV2.sum.pass} of ${n} with a second prompt`,
      `got ${iosV1.sum.pass} of ${n} (it tended to move every setting the same way)`,
      `got ${iosV2.sum.pass} of ${n}. So on iPhone the settings are read in the cloud`,
    ],
  },
  {
    id: "F10",
    number: `${memberRightUnnamed(iosV1.scores)}/${unnamed.size} and ${memberRightUnnamed(iosV2.scores)}/${unnamed.size}`,
    row: [`on the ${unnamed.size} messages whose member it decides (all but the ${named} that start with "@name")`],
    notes: [`as ${named} of the ${n} do. The model decides the other ${unnamed.size}`],
    readme: [
      `On the ${unnamed.size} messages the model decides (all but the ${named} that start with "@name", whose bandmate code sets)`,
      `it was right **${memberRightUnnamed(iosV1.scores)} of ${unnamed.size} with the first prompt and ${memberRightUnnamed(iosV2.scores)} of ${unnamed.size} with the second**`,
    ],
  },
  {
    id: "F11",
    number: `${iosV1.sum.memberRight}/${n}, then ${iosV2.sum.memberRight}/${n}`,
    readme: [
      `Across all ${n} messages the first prompt got ${iosV1.sum.memberRight} of ${n} members right`,
      `of the ${v1Misses.length} misses started with "@gus", where code sets the bandmate anyway`,
      `The second prompt got ${iosV2.sum.memberRight} of ${n}.`,
    ],
  },
  {
    id: "F12",
    number: `${plansUnchanged}/${plans}, ${secs(producerMedian)}`,
    readme: [
      `**${plansUnchanged} of ${plans} test plans needed no fix from the checker, median ${secs(producerMedian)}**`,
      `on ${producerCase.size} fixed cases set down in advance`,
      `All ${plansOnDevice} were answered on the computer, the checker had nothing to fix in ${plansUnchanged} of ${plans}, and the median was ${secs(producerMedian)}`,
      sectionsNote,
    ],
  },
  {
    id: "F13",
    number: `${rightOnBoth(cloud.scores)}/${onBoth()} and ${rightOnBoth(device.scores)}/${onBoth()}, scenes ${rightOnBoth(cloud.scores, "scene")}/${onBoth("scene")} and ${rightOnBoth(device.scores, "scene")}/${onBoth("scene")}`,
    readme: [
      `(on the ${onBoth()} messages both answered: cloud ${rightOnBoth(cloud.scores)}, this computer ${rightOnBoth(device.scores)})`,
      `would get ${rightOnBoth(cloud.scores) - rightOnBoth(device.scores)} more of those ${onBoth()} right`,
      `On the ${onBoth()} messages both answered, the cloud got ${rightOnBoth(cloud.scores)} right and this computer ${rightOnBoth(device.scores)} (everyday scenes: ${rightOnBoth(cloud.scores, "scene")} and ${rightOnBoth(device.scores, "scene")})`,
    ],
  },
  {
    id: "F14",
    number: `${groupSize("plain")}, ${groupSize("scene")}, ${groupSize("indirect")}, ${groupSize("band")} of ${n}`,
    row: [`written by a separate AI agent (${author}) that never saw the app's prompt`],
    readme: [
      `holds ${n} messages written by a separate AI agent (${author}, recorded in \`cases.json\`)`,
      `- ${groupSize("plain")} plain edits`,
      `- ${groupSize("scene")} everyday scenes`,
      `- ${groupSize("indirect")} negations and complaints`,
      `- ${groupSize("band")} for the whole band`,
      `(the same ${n} messages as above)`,
    ],
  },
];

// The numbers as stated. A changed result file shows up here even when the README and FACTS.md change with it.
const stated: Record<string, string> = {
  F1: "43/50",
  F2: "50/50",
  F3: "1.5 s",
  F4: "14/50",
  F5: "46/50",
  F6: "11/15, 0/15, 12/15",
  F7: "16/47, 0/47, 0/47",
  F8: "3.5 s",
  F9: "30/50, then 18/50",
  F10: "41/43 and 43/43",
  F11: "46/50, then 50/50",
  F12: "10/10, 6.6 s",
  F13: "46/46 and 39/46, scenes 12/12 and 8/12",
  F14: "20, 15, 10, 5 of 50",
};

// FACTS.md's table rows by id: | Id | Claim in the README | Number | Source |
const rows = new Map(
  facts
    .split("\n")
    .filter((l) => /^\| F\d+ \|/.test(l))
    .map((line) => {
      const [id, , number] = line.slice(2, -2).split(" | ");
      return [id, { line, number }] as const;
    }),
);

for (const c of claims) {
  test(`${c.id}: ${c.number}, recomputed, is what FACTS.md and the README say`, () => {
    assert.equal(c.number, stated[c.id], `${c.id} now recomputes to ${c.number}, not ${stated[c.id]}`);
    const row = rows.get(c.id);
    assert.ok(row, `FACTS.md has no row for ${c.id}`);
    assert.equal(row.number, c.number, `FACTS.md row ${c.id} gives ${row.number}, not ${c.number}`);
    for (const t of c.row ?? []) assert.ok(row.line.includes(t), `FACTS.md row ${c.id} no longer says: ${t}`);
    for (const t of c.notes ?? []) assert.ok(facts.includes(t), `FACTS.md no longer says: ${t}`);
    for (const t of c.readme) assert.ok(readme.includes(t), `README no longer says: ${t}`);
  });
}

test("every row in FACTS.md is a claim checked here", () => {
  assert.deepEqual([...rows.keys()], claims.map((c) => c.id));
});

test("the scene group has 15 messages and the left-alone count covers 47 settings", () => {
  assert.equal(device.sum.byGroup.scene.n, 15);
  assert.equal(device.sum.sameLabels, 47);
});

test("the cloud answered 46 of 50 and every answer was right; the other 4 were 3 rate-limit errors and 1 server error", () => {
  assert.equal(cloud.sum.valid, 46);
  assert.deepEqual(cloud.scores.filter((s) => s.valid && !s.pass).map((s) => s.id), []);
  assert.deepEqual([...cloudStatuses].sort(), [429, 429, 429, 500]);
});

test("the cloud run's note counts the second pass's failures as they were: rate limits and a server error", () => {
  const note = (cloud.saved as unknown as { note: string }).note;
  assert.ok(note.includes(`(${rateLimited} of them hit the limit again, and ${serverErrors} got a server error)`), note);
});

test("the cloud median comes mostly from a second pass right after the rate limit; the first pass's 17 answers took 0.9 s", () => {
  assert.equal(cloudAnswers.length - fromSecondPass, 17);
  assert.equal(fromSecondPass, 29);
  assert.equal(secs(firstPassMedian), "0.9 s");
});

test("the model decides the member on 43 of the 50 messages; code sets it for the 7 that start with @name", () => {
  assert.equal(unnamed.size, 43);
  assert.deepEqual(
    cases.filter((c) => !unnamed.has(c.id)).map((c) => c.id),
    ["plain-01", "plain-10", "plain-16", "scene-01", "scene-06", "scene-10", "indirect-01"],
  );
});

test("two of the first prompt's 4 member misses start with @gus, which code overrides; code doesn't match the other two", () => {
  assert.deepEqual(v1Misses.filter((s) => !unnamed.has(s.id)).map((s) => s.id), ["scene-01", "indirect-01"]);
  assert.deepEqual(v1Misses.filter((s) => unnamed.has(s.id)).map((s) => s.id), ["scene-05", "scene-09"]);
  assert.ok(readme.includes(`Two of the ${v1Misses.length} misses started with "@gus"`));
  assert.ok(readme.includes("The other two started with a plain name or part"));
});

test("the README and FACTS.md say an AI agent wrote the test messages, as cases.json records, never an unnamed person", () => {
  assert.match(writtenBy, /agent/);
  assert.equal(author, "claude-opus-5-5");
  assert.ok(readme.includes(`A separate AI agent (${author}) wrote the ${n} messages and their expected answers without seeing the app's prompt.`));
  for (const text of [readme, facts]) assert.ok(!/someone (who|else)|separate author/i.test(text), "an unnamed author is back");
});
