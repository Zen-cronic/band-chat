import { test } from "node:test";
import assert from "node:assert/strict";
import { jamPrompt, producerPrompt } from "../src/ai/prompts.ts";
import { SEED_KEY, SEED_PARTS, SEED_TEMPO } from "../src/music/seed.ts";
import { INSTRUMENTS } from "../src/music/theory.ts";

const base = { key: SEED_KEY, tempo: SEED_TEMPO, parts: SEED_PARTS, message: "walk around more" };

test("every member's prompt carries the house style and the key", () => {
  for (const instrument of INSTRUMENTS) {
    const p = jamPrompt({ ...base, instrument });
    assert.match(p, /No emoji, no semicolons/);
    assert.match(p, /D minor, 92 BPM/);
    assert.doesNotMatch(p, /·/);
  }
});

test("a second try hides the old notes and asks for a new idea", () => {
  const p = jamPrompt({ ...base, instrument: "keys", take: 2 });
  assert.doesNotMatch(p, /as \[index, pitch, length, velocity\]/);
  assert.match(p, /clearly different part/);
});

test("the Producer is told the key, tempo and length limits", () => {
  const p = producerPrompt({ key: SEED_KEY, tempo: SEED_TEMPO, loopBars: 2, parts: SEED_PARTS });
  assert.match(p, /"D minor"/);
  assert.match(p, /45 and 120 seconds/);
  assert.match(p, /No emoji, no semicolons/);
});
