import { test } from "node:test";
import assert from "node:assert/strict";
import { compose, seedFrom, NO_EDIT, type Edit } from "../src/music/compose.ts";
import { describeChange, onsetsPerBar } from "../src/music/analysis.ts";
import { INSTRUMENTS, type Instrument } from "../src/music/theory.ts";
import { SEED_KEY, SEED_PARTS } from "../src/music/seed.ts";
import type { Part } from "../src/music/schema.ts";

// The part card under a reply says what changed, measured from the notes. Tapping a "Heard" chip away
// rewrites the loop without that setting (Band.retake, no model call), and the card is drawn again.
// It must not name a change the person just took out.

const others = (except: Instrument) =>
  Object.fromEntries(INSTRUMENTS.filter((i) => i !== except).map((i) => [i, SEED_PARTS[i]])) as Partial<Record<Instrument, Part>>;
const write = (i: Instrument, edit: Edit, message: string, take = 1) =>
  compose(SEED_PARTS[i], edit, { key: SEED_KEY, others: others(i), seed: seedFrom(`${message}:${i}`, take) }).part;

// Gus's reply in the filmed take: Busier, Much higher, Much bouncier, Much punchier, Mood: happy.
const heard: Edit = { ...NO_EDIT, density: 1, register: 2, swing: 2, brightness: 2, mood: "happy" };

test("with Busier tapped away, Gus's card drops Busier and gives the notes a bar now", () => {
  const before = SEED_PARTS.drums;
  const asked = write("drums", heard, "bouncier");
  assert.match(describeChange(before, asked, heard)[0], /^Busier, \d+ notes a bar, was 8$/);

  const edit = { ...heard, density: 0 as const };
  const after = write("drums", edit, "bouncier");
  const now = Math.round(onsetsPerBar(after));
  // The bounce still adds notes before the beats, so the count goes up without "Busier" being asked.
  assert.ok(now > 8, `notes a bar now: ${now}`);
  const summary = describeChange(before, after, edit);
  assert.ok(!summary.some((s) => /busier|sparser/i.test(s)), summary.join(". "));
  assert.equal(summary[0], `${now} notes a bar, was 8`);
});

test("a change that wasn't asked for, or went the other way, is told plainly, without a direction word", () => {
  const before = SEED_PARTS.drums;
  const busier = write("drums", { ...NO_EDIT, density: 2 }, "busier");
  const n = Math.round(onsetsPerBar(busier));
  assert.deepEqual(describeChange(before, busier, { ...NO_EDIT, density: 2 })[0], `Busier, ${n} notes a bar, was 8`);
  assert.deepEqual(describeChange(before, busier, { ...NO_EDIT, density: -1 })[0], `${n} notes a bar, was 8`);
  assert.deepEqual(describeChange(before, busier, NO_EDIT)[0], `${n} notes a bar, was 8`);
  // Without an edit (measurement only), the old wording stays.
  assert.deepEqual(describeChange(before, busier)[0], `Busier, ${n} notes a bar, was 8`);
});
