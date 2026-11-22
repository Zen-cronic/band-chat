import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreCase, summarize, median, percentile, type EditCase } from "../src/eval/score-edits.ts";
import { readEdit, isValidEdit, editPrompt } from "../src/ai/intent-prompt.ts";
import { keywordEdit } from "../src/ai/keywords.ts";
import { NO_EDIT } from "../src/music/compose.ts";

const c: EditCase = {
  id: "t1",
  group: "plain",
  message: "@gus busier and brighter",
  member: "drums",
  expect: { density: "up", register: "any", swing: "same", brightness: "up" },
  mood: "any",
};

test("a case passes only with the right member and every asked direction", () => {
  const right = { ...NO_EDIT, member: "drums" as const, density: 1 as const, brightness: 2 as const, reply: "" };
  assert.equal(scoreCase(c, right, true).pass, true);
  assert.equal(scoreCase(c, { ...right, member: "bass" }, true).pass, false);
  assert.equal(scoreCase(c, { ...right, brightness: 0 }, true).pass, false);
  assert.equal(scoreCase(c, { ...right, density: -1 }, true).pass, false);
  const swung = scoreCase(c, { ...right, swing: 1 }, true);
  assert.equal(swung.pass, true);
  assert.equal(swung.sameMoved, 1);
  assert.equal(scoreCase(c, undefined, false).pass, false);
});

test("answers are read strictly for validity and leniently for use", () => {
  const ok = JSON.stringify({ member: "keys", density: 1, register: 0, swing: -2, brightness: 0, mood: "calm", reply: "sure" });
  assert.equal(isValidEdit(ok), true);
  assert.equal(readEdit(ok)!.swing, -2);
  const loose = JSON.stringify({ member: "keys", density: 5, register: "1", swing: 0, brightness: 0, mood: "angry", reply: "x" });
  assert.equal(isValidEdit(loose), false);
  assert.equal(readEdit(loose)!.density, 2);
  assert.equal(readEdit(loose)!.mood, "unchanged");
  assert.equal(readEdit("not json"), undefined);
  assert.equal(readEdit(JSON.stringify({ member: "singer" })), undefined);
});

test("summary counts and timing helpers", () => {
  const s = summarize([scoreCase(c, { ...NO_EDIT, member: "drums", density: 1, brightness: 1, reply: "" }, true)]);
  assert.equal(s.pass, 1);
  assert.equal(s.byGroup.plain.pass, 1);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 90), 9);
});

test("the word list reads plain requests and flips on 'not' and 'too'", () => {
  assert.deepEqual(
    (({ member, density }) => ({ member, density }))(keywordEdit("@nell busier please")),
    { member: "bass", density: 1 },
  );
  assert.equal(keywordEdit("@otis not so busy").density, -1);
  assert.equal(keywordEdit("the drums are too busy").density, -1);
  assert.equal(keywordEdit("@wren way higher").register, 2);
  assert.equal(keywordEdit("everyone, softer").member, "everyone");
});

test("the prompt carries the message and the house style", () => {
  const p = editPrompt('@gus play it like "rain"');
  assert.match(p, /Message: "@gus play it like 'rain'"/);
  assert.match(p, /No emoji, no semicolons/);
});
