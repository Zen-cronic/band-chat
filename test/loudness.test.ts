import { test } from "node:test";
import assert from "node:assert/strict";
import { songNoteGain, sparseFloor } from "../src/music/loudness.ts";
import { VELOCITY_GAIN } from "../src/music/theory.ts";
import { compose, NO_EDIT } from "../src/music/compose.ts";
import { SEED_KEY, SEED_PARTS } from "../src/music/seed.ts";
import { songToMidi } from "../src/music/midi.ts";
import type { Arrangement } from "../src/music/schema.ts";

test("a soft, sparse part playing alone in a low-energy intro is never near silent", () => {
  // The case that played at about -53 dB: keys made softer and sparser, then a keys-only, low-energy intro.
  const quiet = compose(SEED_PARTS.keys, { ...NO_EDIT, brightness: -2, density: -2 }, { key: SEED_KEY, others: {}, seed: 1 }).part;
  for (const s of quiet.steps) {
    const g = songNoteGain(VELOCITY_GAIN[s.velocity], "low", 1);
    assert.ok(g >= 0.7, `solo gain ${g}`);
  }
  assert.ok(songNoteGain(VELOCITY_GAIN.faint, "low", 2) >= 0.55);
});

test("a full band keeps its own dynamics, and nothing goes above full scale", () => {
  assert.equal(sparseFloor(4), 0);
  assert.equal(songNoteGain(VELOCITY_GAIN.soft, "low", 4), VELOCITY_GAIN.soft * 0.72);
  assert.equal(songNoteGain(VELOCITY_GAIN.loud, "high", 1), VELOCITY_GAIN.loud);
  assert.ok(songNoteGain(1, "high", 1) <= 1);
});

test("the MIDI file uses the same floor", () => {
  const keys = compose(SEED_PARTS.keys, { ...NO_EDIT, brightness: -2 }, { key: SEED_KEY, others: {}, seed: 2 }).part;
  const a: Arrangement = {
    title: "Quiet intro",
    key: "D minor",
    tempo: 92,
    reply: "",
    sections: [{ name: "intro", bars: 2, instruments: ["keys"], energy: "low", fill: false }],
  };
  const bytes = songToMidi({ title: a.title, tempo: 92, parts: { ...SEED_PARTS, keys }, arrangement: a, loopBars: 2 });
  // every note-on velocity in the file is at least 0.7 of full scale
  const vels: number[] = [];
  for (let i = 0; i < bytes.length - 2; i++) if ((bytes[i] & 0xf0) === 0x90 && bytes[i + 2] > 0 && bytes[i + 1] < 128) vels.push(bytes[i + 2]);
  assert.ok(vels.length > 0);
  assert.ok(vels.every((v) => v >= Math.round(127 * 0.7) - 1), String(vels));
});

test("sparse sections get a level lift, full sections none", async () => {
  const { sparseMakeupDb } = await import("../src/music/loudness.ts");
  assert.equal(sparseMakeupDb(1), 12);
  assert.equal(sparseMakeupDb(2), 5);
  assert.equal(sparseMakeupDb(3), 0);
  assert.equal(sparseMakeupDb(4), 0);
});
