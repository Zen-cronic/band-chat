// Every number the README states about reading messages is recomputed here from the saved raw answers,
// and the README and FACTS.md must still say it. Change a result or the wording and this test fails.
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

const run = (label: string) => {
  const saved = load(label);
  const scores = scoreRun(cases, saved.runs);
  const ms = saved.runs.filter((r) => typeof r.ms === "number").map((r) => r.ms!);
  return { saved, scores, sum: summarize(scores), median: median(ms) };
};

const device = run("2026-11-22-on-device");
const cloud = run("2026-11-22-cloud");
const iosV1 = run("2026-11-22-ios-on-device");
const iosV2 = run("2026-11-22-ios-retest");
// The word list is run fresh from today's code, not read from a file.
const words = summarize(scoreEdits(cases, cases.map((c) => keywordEdit(c.message))));

// The messages whose member the model decides: the app sets the member in code only for "@name ..." and "name: ...",
// so these are the ones the app's own parseMessage finds no name in.
const unnamed = new Set(cases.filter((c) => parseMessage(c.message).target === undefined).map((c) => c.id));
// The Producer's on-device half: each saved plan re-checked by today's checker against its own case.
const producerRun: { runs: { id: string; raw?: string; source?: string; ms: number }[] } = JSON.parse(
  readFileSync("eval/producer-device/results/2026-11-24-producer-device.json", "utf8"),
);
const producerCase = new Map(producerCases().map((c) => [c.id, c.input]));
const producerUnchanged = producerRun.runs.filter((r) => {
  const c = producerCase.get(r.id)!;
  return r.source === "on_device" && r.raw && checkArrangement(r.raw, { key: c.key, tempo: c.tempo, loopBars: c.loopBars }).status === "ok";
}).length;
const producerMedian = median(producerRun.runs.map((r) => r.ms));

const memberRightUnnamed = (scores: ReturnType<typeof scoreRun>) =>
  `${scores.filter((s) => unnamed.has(s.id) && s.memberRight).length}/${unnamed.size}`;

// The cloud got no answer for some messages (rate limit, server error), so it is also compared on the ones both answered.
const bothAnswered = new Set(cloud.scores.filter((s) => s.valid).map((s) => s.id));
const rightOnBoth = (scores: ReturnType<typeof scoreRun>, group?: string) => {
  const on = scores.filter((s) => bothAnswered.has(s.id) && (!group || s.group === group));
  return `${on.filter((s) => s.pass).length}/${on.length}`;
};
// The cloud run's answers come from two passes: the first hit the free tier's limit, and a second pass right after
// it answered the rest. The first pass is saved on its own.
const cloudFirstPass = load("2026-11-22-cloud-first-pass");
const firstPassIds = new Set(cloudFirstPass.runs.filter((r) => r.raw).map((r) => r.id));
const firstPassMedian = median(cloudFirstPass.runs.filter((r) => r.raw && typeof r.ms === "number").map((r) => r.ms!));

const claims: { id: string; value: string; readme: string }[] = [
  { id: "F1", value: `${device.sum.pass}/${device.sum.n}`, readme: "**43 of 50 messages read right on this computer.**" },
  { id: "F2", value: `${device.saved.runs.filter((r) => r.source === "on_device").length}/50`, readme: "All 50 were answered on the device" },
  { id: "F3", value: `${(device.median / 1000).toFixed(1)} s`, readme: "with a median of 1.5 s" },
  { id: "F4", value: `${words.pass}/${words.n}`, readme: "a word list scored 14 of 50" },
  { id: "F5", value: `${cloud.sum.pass}/${cloud.sum.n}`, readme: "scored 46 of 50: all 46 of its answers were right, and the other 4 calls failed (3 on the free tier's rate limit, 1 on a server error)" },
  { id: "F6", value: `${device.sum.byGroup.scene.pass}/${words.byGroup.scene?.pass ?? 0}/${cloud.sum.byGroup.scene.pass}`, readme: "| Everyday scenes | 11/15 | 0/15 | 12/15 |" },
  { id: "F7", value: `${device.sum.sameMoved}/${device.sum.sameLabels}`, readme: "| Settings moved that should have been left alone | 16/47 | 0/47 | 0/47 |" },
  { id: "F8", value: `${(cloud.median / 1000).toFixed(1)} s`, readme: "| Median time | 1.5 s | instant | 3.5 s |" },
  { id: "F9", value: `${iosV1.sum.pass}/50 then ${iosV2.sum.pass}/50`, readme: "right 30 of 50 times, then 18 of 50 with a second prompt" },
  { id: "F10", value: `${memberRightUnnamed(iosV1.scores)} and ${memberRightUnnamed(iosV2.scores)}`, readme: "**41 of 43 with the first prompt and 43 of 43 with the second**" },
  { id: "F12", value: `${producerUnchanged}/${producerRun.runs.length}, ${(producerMedian / 1000).toFixed(1)} s`, readme: "**10 of 10 test plans needed no fix from the checker, median 6.6 s**" },
  { id: "F11", value: `${iosV1.sum.memberRight}/50 then ${iosV2.sum.memberRight}/50`, readme: "the first prompt got 46 of 50 members right" },
  {
    id: "F13",
    value: `${rightOnBoth(cloud.scores)} and ${rightOnBoth(device.scores)}, scenes ${rightOnBoth(cloud.scores, "scene")} and ${rightOnBoth(device.scores, "scene")}`,
    readme: "On the 46 messages both answered, the cloud got 46 right and this computer 39 (everyday scenes: 12 and 8)",
  },
];

const expected: Record<string, string> = {
  F1: "43/50",
  F2: "50/50",
  F3: "1.5 s",
  F4: "14/50",
  F5: "46/50",
  F6: "11/0/12",
  F7: "16/47",
  F8: "3.5 s",
  F9: "30/50 then 18/50",
  F10: "41/43 and 43/43",
  F11: "46/50 then 50/50",
  F12: "10/10, 6.6 s",
  F13: "46/46 and 39/46, scenes 12/12 and 8/12",
};

for (const c of claims) {
  test(`${c.id}: recomputed ${c.value} matches the README and FACTS.md`, () => {
    assert.equal(c.value, expected[c.id], `${c.id} no longer recomputes to the stated number`);
    assert.ok(readme.includes(c.readme), `README no longer says: ${c.readme}`);
    assert.match(facts, new RegExp(`\\| ${c.id} \\|`), `FACTS.md has no row for ${c.id}`);
  });
}

test("the scene group has 15 messages and the left-alone count covers 47 settings", () => {
  assert.equal(device.sum.byGroup.scene.n, 15);
  assert.equal(device.sum.sameLabels, 47);
});

test("the cloud answered 46 of 50 and every answer was right; the other 4 were 3 rate-limit errors and 1 server error", () => {
  assert.equal(cloud.sum.valid, 46);
  assert.deepEqual(cloud.scores.filter((s) => s.valid && !s.pass).map((s) => s.id), []);
  const statuses = cloud.saved.runs.filter((r) => !r.raw).map((r) => JSON.parse(r.error!).httpStatus);
  assert.deepEqual(statuses.sort(), [429, 429, 429, 500]);
  assert.ok(readme.includes("would get 7 more of those 46 right"));
  assert.equal(Number(rightOnBoth(cloud.scores).split("/")[0]) - Number(rightOnBoth(device.scores).split("/")[0]), 7);
});

test("the cloud median comes mostly from a second pass right after the rate limit; the first pass's 17 answers took 0.9 s", () => {
  const answered = cloud.saved.runs.filter((r) => r.raw);
  assert.equal(answered.filter((r) => firstPassIds.has(r.id)).length, 17);
  assert.equal(answered.filter((r) => !firstPassIds.has(r.id)).length, 29);
  assert.equal(`${(firstPassMedian / 1000).toFixed(1)} s`, "0.9 s");
  assert.match(facts, /\| F8 \|[^\n]*29 of the 46 answers come from a second pass[^\n]*The first pass's 17 answers had a median of 0\.9 s/);
});

test("the model decides the member on 43 of the 50 messages; code sets it for the 7 that start with @name", () => {
  assert.equal(unnamed.size, 43);
  assert.deepEqual(
    cases.filter((c) => !unnamed.has(c.id)).map((c) => c.id),
    ["plain-01", "plain-10", "plain-16", "scene-01", "scene-06", "scene-10", "indirect-01"],
  );
});
