import { test } from "node:test";
import assert from "node:assert/strict";
import { compose, measure, MOODS, NO_EDIT, seedFrom, SETTINGS, type Edit, type Level } from "../src/music/compose.ts";
import { checkPart } from "../src/music/validator.ts";
import { similarity } from "../src/music/analysis.ts";
import { SEED_KEY, SEED_PARTS } from "../src/music/seed.ts";
import { INSTRUMENTS, type Instrument } from "../src/music/theory.ts";
import type { Part } from "../src/music/schema.ts";

const others = (except: Instrument, parts: Record<Instrument, Part> = SEED_PARTS) =>
  Object.fromEntries(INSTRUMENTS.filter((i) => i !== except).map((i) => [i, parts[i]]));
const SEEDS = ["a", "rainy bus", "Friday night", "lunch break", "exam week", "late shift", "market"].map((t) => seedFrom(t));
const LEVELS_TO_TEST: Level[] = [-2, -1, 1, 2];

// Starting points: the seed jam plus one variation of each part, so the rules aren't tuned to one loop.
function startingParts(i: Instrument): Part[] {
  const varied = compose(SEED_PARTS[i], { ...NO_EDIT, density: 1, swing: 1 }, { key: SEED_KEY, others: others(i), seed: 99 }).part;
  return [SEED_PARTS[i], varied];
}

test("every setting moves its own measure the asked way, for every member, level and seed", () => {
  const failures: string[] = [];
  let cases = 0;
  for (const i of INSTRUMENTS) {
    for (const start of startingParts(i)) {
      for (const setting of SETTINGS) {
        for (const level of LEVELS_TO_TEST) {
          for (const seed of SEEDS) {
            cases++;
            const edit: Edit = { ...NO_EDIT, [setting]: level };
            const { part, changes } = compose(start, edit, { key: SEED_KEY, others: others(i), seed });
            const before = measure(start, setting);
            const after = measure(part, setting);
            const moved = level > 0 ? after > before : after < before;
            if (!moved) failures.push(`${i} ${setting} ${level} seed ${seed}: ${before.toFixed(3)} -> ${after.toFixed(3)}`);
            if (changes.length) failures.push(`${i} ${setting} ${level} seed ${seed}: checker fixed ${changes.join(", ")}`);
            const again = checkPart(JSON.stringify({ reply: "", ...part }), i, { key: SEED_KEY, others: others(i) });
            if (again.status !== "ok") failures.push(`${i} ${setting} ${level}: not clean on a second check`);
          }
        }
      }
    }
  }
  assert.ok(cases >= 400);
  assert.deepEqual(failures, []);
});

test("a bigger level moves at least as far as a smaller one", () => {
  for (const i of INSTRUMENTS) {
    for (const setting of SETTINGS) {
      for (const sign of [-1, 1]) {
        const ctx = { key: SEED_KEY, others: others(i), seed: SEEDS[1] };
        const one = measure(compose(SEED_PARTS[i], { ...NO_EDIT, [setting]: sign }, ctx).part, setting);
        const two = measure(compose(SEED_PARTS[i], { ...NO_EDIT, [setting]: 2 * sign }, ctx).part, setting);
        assert.ok(sign > 0 ? two >= one : two <= one, `${i} ${setting} ${sign}: ${one} then ${two}`);
      }
    }
  }
});

test("two settings at once both move the asked way", () => {
  const pairs: [keyof Edit, keyof Edit][] = [
    ["density", "register"],
    ["density", "brightness"],
    ["register", "brightness"],
    ["swing", "brightness"],
    ["register", "swing"],
  ];
  const failures: string[] = [];
  for (const i of INSTRUMENTS) {
    for (const [a, b] of pairs) {
      for (const [la, lb] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as [Level, Level][]) {
        const edit = { ...NO_EDIT, [a]: la, [b]: lb } as Edit;
        const { part } = compose(SEED_PARTS[i], edit, { key: SEED_KEY, others: others(i), seed: SEEDS[2] });
        for (const [s, l] of [[a, la], [b, lb]] as [typeof SETTINGS[number], Level][]) {
          const d = measure(part, s) - measure(SEED_PARTS[i], s);
          if (!(l > 0 ? d > 0 : d < 0)) failures.push(`${i} ${a}${la} ${b}${lb}: ${s} moved ${d.toFixed(3)}`);
        }
      }
    }
  }
  assert.deepEqual(failures, []);
});

test("a mood changes the line but not how busy, high, bouncy or loud it is", () => {
  for (const i of INSTRUMENTS) {
    for (const mood of MOODS.filter((m) => m !== "unchanged")) {
      const { part } = compose(SEED_PARTS[i], { ...NO_EDIT, mood }, { key: SEED_KEY, others: others(i), seed: 1 });
      // A note moved off a rub with the band may shift the average pitch by a semitone at most.
      for (const s of SETTINGS) {
        const d = Math.abs(measure(part, s) - measure(SEED_PARTS[i], s));
        assert.ok(d <= (s === "register" ? 1 : 1e-9), `${i} ${mood} moved ${s} by ${d}`);
      }
    }
  }
});

test("the same edit with a different message gives a different take", () => {
  let different = 0;
  let total = 0;
  for (const i of INSTRUMENTS) {
    for (const setting of SETTINGS) {
      const edit = { ...NO_EDIT, [setting]: 1 } as Edit;
      const a = compose(SEED_PARTS[i], edit, { key: SEED_KEY, others: others(i), seed: seedFrom("walk to school") }).part;
      const b = compose(SEED_PARTS[i], edit, { key: SEED_KEY, others: others(i), seed: seedFrom("walk to school", 2) }).part;
      total++;
      if (similarity(a, b) < 1) different++;
    }
  }
  assert.ok(different / total >= 0.5, `${different} of ${total} differ`);
});

test("no edit means no change", () => {
  for (const i of INSTRUMENTS) {
    const { part } = compose(SEED_PARTS[i], NO_EDIT, { key: SEED_KEY, others: others(i), seed: 3 });
    assert.equal(similarity(part, SEED_PARTS[i], "full"), 1);
  }
});
