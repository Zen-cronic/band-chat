import { test } from "node:test";
import assert from "node:assert/strict";
import { keyShift, resizePart, transposeBand, transposePart, transposePitch } from "../src/music/transform.ts";
import { compose, seedFrom, NO_EDIT } from "../src/music/compose.ts";
import { checkArrangement, checkPart } from "../src/music/validator.ts";
import { producerPrompt } from "../src/ai/prompts.ts";
import { INSTRUMENTS, KEYS, LOOP_LENGTHS, SPECS, STEPS_PER_BAR, inKey, keyName, parseKeyName, type Instrument, type Key } from "../src/music/theory.ts";
import { SEED_KEY, SEED_PARTS, SEED_TEMPO } from "../src/music/seed.ts";
import type { Part } from "../src/music/schema.ts";

// Changing the key or the loop length during a session. Code moves every note; no model is asked.

const G_MAJOR: Key = { tonic: 7, mode: "major" };
const others = (parts: Record<Instrument, Part>, except: Instrument) => {
  const o: Partial<Record<Instrument, Part>> = { ...parts };
  delete o[except];
  return o;
};

test("the key picker offers all 24 major and minor keys, each with a name the checker reads back", () => {
  assert.equal(KEYS.length, 24);
  for (const k of KEYS) assert.deepEqual(parseKeyName(keyName(k)), k);
  assert.ok(KEYS.some((k) => keyName(k) === keyName(SEED_KEY)));
});

test("the shift between tonics is the short way, at most 6 semitones", () => {
  assert.equal(keyShift(SEED_KEY, G_MAJOR), 5);
  assert.equal(keyShift(SEED_KEY, { tonic: 0, mode: "minor" }), -2);
  for (const k of KEYS) assert.ok(Math.abs(keyShift(SEED_KEY, k)) <= 6);
});

test("a note keeps its scale degree: D minor's chord D F A becomes G major's G B D", () => {
  assert.deepEqual([62, 65, 69].map((p) => transposePitch(p, SEED_KEY, G_MAJOR)), [67, 71, 74]);
  // Same mode: every note moves by the same interval.
  assert.deepEqual([62, 65, 69].map((p) => transposePitch(p, SEED_KEY, { tonic: 0, mode: "minor" })), [60, 63, 67]);
});

test("in every key, every pitched note is in key and in range, the rhythm is untouched, and the drums don't change", () => {
  for (const key of KEYS) {
    const { parts } = transposeBand(SEED_PARTS, SEED_KEY, key);
    assert.deepEqual(parts.drums, SEED_PARTS.drums);
    for (const i of INSTRUMENTS) {
      if (i === "drums") continue;
      const p = parts[i];
      assert.equal(p.bars, SEED_PARTS[i].bars);
      for (const s of p.steps) {
        assert.ok(inKey(s.pitch, key), `${i} ${s.pitch} not in ${keyName(key)}`);
        assert.ok(s.pitch >= SPECS[i].low && s.pitch <= SPECS[i].high, `${i} ${s.pitch} out of range in ${keyName(key)}`);
      }
      // The checker passes the part against the rest of the band in the new key.
      const again = checkPart(JSON.stringify({ reply: "", ...p }), i, { key, others: others(parts, i) });
      assert.ok(again.part, `${i} in ${keyName(key)}: ${again.reason}`);
      assert.deepEqual(new Set(p.steps.map((s) => s.index)), new Set(SEED_PARTS[i].steps.map((s) => s.index)));
    }
  }
});

test("moving to a key and back gives the same notes (same mode)", () => {
  for (const key of KEYS.filter((k) => k.mode === SEED_KEY.mode)) {
    for (const i of INSTRUMENTS) {
      const there = transposePart(SEED_PARTS[i], SEED_KEY, key);
      assert.deepEqual(transposePart(there, key, SEED_KEY), SEED_PARTS[i], `${i} via ${keyName(key)}`);
    }
  }
});

test("after a key change, the next message's notes are written in the new key", () => {
  const { parts } = transposeBand(SEED_PARTS, SEED_KEY, G_MAJOR);
  const { part, changes } = compose(parts.lead, { ...NO_EDIT, density: 2, register: 1 }, { key: G_MAJOR, others: others(parts, "lead"), seed: seedFrom("more notes:lead") });
  assert.deepEqual(changes, []);
  assert.ok(part.steps.every((s) => inKey(s.pitch, G_MAJOR)));
});

test("the Producer's prompt and its key-and-tempo check use the band's current key and loop length", () => {
  const { parts } = transposeBand(SEED_PARTS, SEED_KEY, G_MAJOR);
  const prompt = producerPrompt({ key: G_MAJOR, tempo: SEED_TEMPO, loopBars: 4, parts });
  assert.match(prompt, /a 4-bar loop in G major at 92 BPM/);
  assert.match(prompt, /Keep the key as "G major"/);
  const plan = (key: string) =>
    JSON.stringify({
      title: "Walk to school", key, tempo: SEED_TEMPO, reply: "Here it is.",
      sections: [
        { name: "intro", bars: 4, instruments: ["keys"], energy: "low", fill: false },
        { name: "verse", bars: 8, instruments: ["drums", "bass", "keys"], energy: "medium", fill: true },
        { name: "chorus", bars: 8, instruments: ["drums", "bass", "keys", "lead"], energy: "high", fill: false },
        { name: "outro", bars: 4, instruments: ["keys", "lead"], energy: "low", fill: false },
      ],
    });
  const jam = { key: G_MAJOR, tempo: SEED_TEMPO, loopBars: 4 };
  const ok = checkArrangement(plan("G major"), jam);
  assert.equal(ok.status, "ok", JSON.stringify(ok.changes));
  // A plan in the old key is held to the new one.
  const old = checkArrangement(plan("D minor"), jam);
  assert.equal(old.arrangement!.key, "G major");
  assert.ok(old.changes.some((c) => c.kind === "key" && /Kept your key, G major/.test(c.message)));
  // Sections are whole 4-bar loops.
  const odd = checkArrangement(plan("G major").replace('"bars":4,"instruments":["keys"]', '"bars":6,"instruments":["keys"]'), jam);
  assert.ok(odd.arrangement!.sections.every((s) => s.bars % 4 === 0));
});

test("loop length: a longer loop repeats the part, a shorter one keeps its first bars", () => {
  for (const i of INSTRUMENTS) {
    const part = SEED_PARTS[i];
    for (const bars of LOOP_LENGTHS) {
      const out = resizePart(part, bars);
      assert.equal(out.bars, bars);
      assert.ok(out.steps.every((s) => s.index >= 0 && s.index < bars * STEPS_PER_BAR));
      // Every note fits in the loop.
      const check = checkPart(JSON.stringify({ reply: "", ...out }), i, { key: SEED_KEY, others: {} });
      assert.ok(check.part, `${i} at ${bars} bars: ${check.reason}`);
      assert.ok(!check.changes.some((c) => c.kind === "grid" || c.kind === "length"), `${i} at ${bars}: ${JSON.stringify(check.changes)}`);
      // What plays in each bar is the same as before wherever both loops have that bar.
      const at = (p: Part, step: number) => p.steps.filter((s) => s.index === step % (p.bars * STEPS_PER_BAR)).map((s) => s.pitch);
      const shared = Math.min(bars, part.bars) * STEPS_PER_BAR;
      for (let step = 0; step < Math.max(bars, part.bars) * STEPS_PER_BAR; step++) {
        if (bars >= part.bars || step < shared) assert.deepEqual(at(out, step), at(part, step), `${i} ${part.bars}->${bars} step ${step}`);
      }
    }
  }
  // Deterministic: the same input gives the same part.
  assert.deepEqual(resizePart(SEED_PARTS.bass, 4), resizePart(SEED_PARTS.bass, 4));
  assert.equal(resizePart(SEED_PARTS.bass, 4).steps.length, SEED_PARTS.bass.steps.length * 2);
  assert.equal(resizePart(SEED_PARTS.drums, 4).steps.length, SEED_PARTS.drums.steps.length * 4);
});

test("a note held past the end of a shorter loop is shortened to fit", () => {
  const part: Part = { instrument: "keys", bars: 2, steps: [{ index: 12, pitch: 62, length: "half", velocity: "soft" }, { index: 16, pitch: 62, length: "whole", velocity: "soft" }] };
  const out = resizePart(part, 1);
  assert.deepEqual(out.steps, [{ index: 12, pitch: 62, length: "quarter", velocity: "soft" }]);
});

test("a 4-bar part passes the checker and edits keep it 4 bars", () => {
  const parts = Object.fromEntries(INSTRUMENTS.map((i) => [i, resizePart(SEED_PARTS[i], 4)])) as Record<Instrument, Part>;
  for (const i of INSTRUMENTS) {
    const { part, changes } = compose(parts[i], { ...NO_EDIT, density: 1, swing: 1 }, { key: SEED_KEY, others: others(parts, i), seed: seedFrom(`busier:${i}`) });
    assert.deepEqual(changes, [], i);
    assert.equal(part.bars, 4, i);
    assert.ok(part.steps.some((s) => s.index >= 3 * STEPS_PER_BAR), `${i} has notes in bar 4`);
  }
  // A 3-bar answer is read as 4 bars.
  const three = checkPart(JSON.stringify({ reply: "", instrument: "bass", bars: 3, steps: [{ index: 0, pitch: 38, length: "quarter", velocity: "loud" }] }), "bass", { key: SEED_KEY, others: {} });
  assert.equal(three.part!.bars, 4);
});
