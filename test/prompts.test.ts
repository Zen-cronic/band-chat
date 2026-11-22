import { test } from "node:test";
import assert from "node:assert/strict";
import { producerPrompt } from "../src/ai/prompts.ts";
import { SEED_KEY, SEED_PARTS, SEED_TEMPO } from "../src/music/seed.ts";
import { INSTRUMENTS } from "../src/music/theory.ts";

const base = { key: SEED_KEY, tempo: SEED_TEMPO, parts: SEED_PARTS, message: "walk around more" };

test("the Producer is told the key, tempo and length limits", () => {
  const p = producerPrompt({ key: SEED_KEY, tempo: SEED_TEMPO, loopBars: 2, parts: SEED_PARTS });
  assert.match(p, /"D minor"/);
  assert.match(p, /45 and 120 seconds/);
  assert.match(p, /No emoji, no semicolons/);
});
