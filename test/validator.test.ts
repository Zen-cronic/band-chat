import { test } from "node:test";
import assert from "node:assert/strict";
import { checkArrangement, checkPart, cleanReply } from "../src/music/validator.ts";
import { SEED_KEY, SEED_PARTS, SEED_TEMPO } from "../src/music/seed.ts";
import { similarity, describeChange } from "../src/music/analysis.ts";
import { INSTRUMENTS, inKey, SPECS, type Instrument } from "../src/music/theory.ts";
import type { Part } from "../src/music/schema.ts";

const others = (except: Instrument) =>
  Object.fromEntries(INSTRUMENTS.filter((i) => i !== except).map((i) => [i, SEED_PARTS[i]]));
const ctx = (i: Instrument) => ({ key: SEED_KEY, others: others(i) });
const reply = (part: { instrument: string; steps: unknown[]; bars?: number }, text = "Sure thing") =>
  JSON.stringify({ reply: text, bars: 1, ...part });

test("the seed jam passes every check unchanged", () => {
  for (const i of INSTRUMENTS) {
    const r = checkPart(JSON.stringify({ reply: "ok", ...SEED_PARTS[i] }), i, ctx(i));
    assert.equal(r.status, "ok", `${i}: ${JSON.stringify(r.changes)}`);
    assert.deepEqual(r.part, SEED_PARTS[i]);
  }
});

test("an out-of-key note is moved into the key and logged", () => {
  // C sharp (61) is not in D minor.
  const r = checkPart(reply({ instrument: "lead", steps: [{ index: 2, pitch: 61, length: "eighth", velocity: "medium" }, { index: 6, pitch: 69, length: "eighth", velocity: "medium" }] }), "lead", ctx("lead"));
  assert.equal(r.status, "fixed");
  assert.ok(r.part!.steps.every((s) => inKey(s.pitch, SEED_KEY)));
  assert.match(r.changes.find((c) => c.kind === "key")!.message, /Moved 1 note into D minor/);
});

test("a note outside the instrument's range moves by an octave", () => {
  const r = checkPart(reply({ instrument: "bass", steps: [{ index: 0, pitch: 74, length: "quarter", velocity: "loud" }, { index: 8, pitch: 38, length: "quarter", velocity: "loud" }] }), "bass", ctx("bass"));
  assert.equal(r.status, "fixed");
  const p = r.part!.steps[0].pitch;
  assert.ok(p >= SPECS.bass.low && p <= SPECS.bass.high);
  assert.equal(p % 12, 74 % 12);
});

test("drum hits outside the kit go to the nearest kit piece", () => {
  const r = checkPart(reply({ instrument: "drums", steps: [{ index: 0, pitch: 36, length: "eighth", velocity: "loud" }, { index: 4, pitch: 38, length: "eighth", velocity: "loud" }, { index: 8, pitch: 36, length: "eighth", velocity: "loud" }, { index: 12, pitch: 60, length: "eighth", velocity: "loud" }] }), "drums", ctx("drums"));
  assert.equal(r.status, "fixed");
  assert.equal(r.status, "fixed");
  assert.equal(r.part!.steps.length, 4);
  assert.ok(r.part!.steps.every((st) => st.pitch >= 36 && st.pitch <= 51));
});

test("a 1-bar part with notes in bar 2 becomes a 2-bar loop, and notes past the loop are dropped", () => {
  const steps = [0, 8, 20, 24].map((index) => ({ index, pitch: 50, length: "eighth", velocity: "medium" }));
  const r = checkPart(reply({ instrument: "bass", steps }), "bass", ctx("bass"));
  assert.equal(r.part!.bars, 2);
  const r2 = checkPart(JSON.stringify({ reply: "x", instrument: "bass", bars: 2, steps: [...steps, { index: 40, pitch: 50, length: "eighth", velocity: "medium" }] }), "bass", ctx("bass"));
  assert.ok(r2.changes.some((c) => c.kind === "grid"));
  assert.equal(r2.part!.steps.length, 4);
});

test("a part that is too busy is thinned on the weakest steps first", () => {
  const steps = Array.from({ length: 16 }, (_, index) => ({ index, pitch: 38, length: "sixteenth", velocity: "medium" }));
  const r = checkPart(reply({ instrument: "bass", steps }), "bass", ctx("bass"));
  const indexes = r.part!.steps.map((s) => s.index);
  assert.equal(indexes.length, SPECS.bass.maxOnsetsPerBar);
  for (const beat of [0, 4, 8, 12]) assert.ok(indexes.includes(beat));
  assert.ok(r.changes.some((c) => c.kind === "density"));
});

test("chords keep at most four notes", () => {
  const steps = [62, 65, 69, 72, 74, 77].map((pitch) => ({ index: 0, pitch, length: "half", velocity: "soft" }));
  const more = [62, 65].map((pitch) => ({ index: 8, pitch, length: "half", velocity: "soft" }));
  const r = checkPart(reply({ instrument: "keys", steps: [...steps, ...more] }), "keys", ctx("keys"));
  const kept = r.part!.steps.filter((s) => s.index === 0).map((s) => s.pitch);
  assert.deepEqual(kept, [62, 65, 69, 72]);
});

test("keys drop the higher note of a minor second on a beat", () => {
  const r = checkPart(reply({ instrument: "keys", steps: [{ index: 0, pitch: 64, length: "half", velocity: "soft" }, { index: 0, pitch: 65, length: "half", velocity: "soft" }, { index: 0, pitch: 69, length: "half", velocity: "soft" }, { index: 8, pitch: 62, length: "half", velocity: "soft" }] }), "keys", { key: SEED_KEY, others: {} });
  assert.deepEqual(r.part!.steps.filter((s) => s.index === 0).map((s) => s.pitch), [64, 69]);
});

test("a semitone rub against the bass on a beat is moved", () => {
  const bass: Part = { instrument: "bass", bars: 1, steps: [{ index: 0, pitch: 40, length: "half", velocity: "loud" }] }; // E
  const r = checkPart(
    reply({ instrument: "keys", steps: [{ index: 0, pitch: 65, length: "quarter", velocity: "soft" }, { index: 8, pitch: 69, length: "quarter", velocity: "soft" }] }), // F against E
    "keys",
    { key: SEED_KEY, others: { bass } },
  );
  assert.ok(r.changes.some((c) => c.kind === "clash"));
  assert.notEqual(r.part!.steps[0].pitch, 65);
});

test("unreadable, wrong-member, empty and mostly-broken answers are rejected", () => {
  assert.equal(checkPart("{not json", "drums", ctx("drums")).status, "rejected");
  assert.equal(checkPart(reply({ instrument: "keys", steps: [] }), "drums", ctx("drums")).status, "rejected");
  assert.equal(checkPart(reply({ instrument: "lead", steps: [] }), "lead", ctx("lead")).status, "rejected");
  const broken = [0, 2, 4].map((index) => ({ index: index + 100, pitch: 69, length: "eighth", velocity: "soft" }));
  const r = checkPart(reply({ instrument: "lead", steps: [...broken, { index: 0, pitch: 69, length: "eighth", velocity: "soft" }] }), "lead", ctx("lead"));
  assert.equal(r.status, "rejected");
  assert.match(r.reason!, /Too much had to change/);
});

test("model-written chat lines follow the house style", () => {
  assert.equal(cleanReply("More swing \u00B7 less hats; got it \u{1F941}", "x"), "More swing, less hats, got it");
  assert.equal(cleanReply(42, "fallback"), "fallback");
  assert.ok(cleanReply("a".repeat(200), "x").length <= 90);
});

test("the same part twice is detected", () => {
  assert.equal(similarity(SEED_PARTS.drums, SEED_PARTS.drums), 1);
  assert.ok(similarity(SEED_PARTS.drums, SEED_PARTS.bass) < 0.1);
  assert.deepEqual(describeChange(SEED_PARTS.lead, SEED_PARTS.lead), []);
});

const jam = { key: SEED_KEY, tempo: SEED_TEMPO, loopBars: 2 };
const plan = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    title: "Saturday Errands",
    key: "D minor",
    tempo: SEED_TEMPO,
    reply: "Here it is",
    sections: [
      { name: "intro", bars: 4, instruments: ["keys"], energy: "low", fill: false },
      { name: "verse", bars: 8, instruments: ["drums", "bass", "keys"], energy: "medium", fill: false },
      { name: "chorus", bars: 8, instruments: ["drums", "bass", "keys", "lead"], energy: "high", fill: true },
      { name: "outro", bars: 4, instruments: ["keys", "lead"], energy: "low", fill: false },
    ],
    ...over,
  });

test("a good song plan passes and lasts 45 to 120 seconds", () => {
  const r = checkArrangement(plan(), jam);
  assert.equal(r.status, "ok", JSON.stringify(r.changes));
  assert.ok(r.seconds >= 45 && r.seconds <= 120);
});

test("the plan keeps the band's key and tempo", () => {
  const r = checkArrangement(plan({ key: "E minor", tempo: 120 }), jam);
  assert.equal(r.status, "fixed");
  assert.equal(r.arrangement!.key, "D minor");
  assert.equal(r.arrangement!.tempo, SEED_TEMPO);
  assert.ok(r.changes.some((c) => /Kept your key/.test(c.message)));
  assert.ok(r.changes.some((c) => /Kept your tempo/.test(c.message)));
});

test("too-short plans are lengthened, too-long ones shortened, tiny ones rejected", () => {
  const short = checkArrangement(plan({ sections: [{ name: "intro", bars: 2, instruments: ["keys"], energy: "low", fill: false }, { name: "verse", bars: 2, instruments: ["bass"], energy: "low", fill: false }, { name: "outro", bars: 2, instruments: ["keys"], energy: "low", fill: false }] }), jam);
  assert.ok(short.seconds >= 45);
  const long = checkArrangement(plan({ sections: Array.from({ length: 8 }, () => ({ name: "chorus", bars: 16, instruments: ["drums"], energy: "high", fill: true })) }), jam);
  assert.ok(long.seconds <= 120);
  assert.equal(long.arrangement!.sections.length, 6);
  assert.equal(checkArrangement(plan({ sections: [{ name: "verse", bars: 8, instruments: ["drums"], energy: "low", fill: false }] }), jam).status, "rejected");
});

test("a velocity-only change is not the same part", () => {
  const softer = { ...SEED_PARTS.lead, steps: SEED_PARTS.lead.steps.map((s) => ({ ...s, velocity: "soft" as const })) };
  assert.equal(similarity(softer, SEED_PARTS.lead), 1);
  assert.ok(similarity(softer, SEED_PARTS.lead, "full") < 0.9);
});

test("a part written out twice keeps one copy instead of being refused", () => {
  const once = [0, 4, 8, 12].map((index) => ({ index, pitch: 38, length: "eighth", velocity: "medium" }));
  const r = checkPart(reply({ instrument: "bass", steps: [...once, ...once.map((s) => ({ ...s, length: "quarter" }))] }), "bass", ctx("bass"));
  assert.equal(r.status, "fixed");
  assert.equal(r.part!.steps.length, 4);
  assert.equal(r.notesChanged, 4);
});

test("one note a bar reads as one note, not one notes", async () => {
  const { notesABar } = await import("../src/music/analysis.ts");
  assert.equal(notesABar(1), "1 note a bar");
  assert.equal(notesABar(0), "0 notes a bar");
  assert.equal(notesABar(5), "5 notes a bar");
});
