// Changing the band's key or loop length. Code only: every note is moved by a rule, never written by a model.
//   key    -> each note keeps its scale degree and octave, moved to the new key by the shortest way
//             (at most 6 semitones), so a chord stays a chord and a melody keeps its shape
//   length -> a shorter loop keeps its first bars, a longer one repeats the part until it fills the bars

import { INSTRUMENTS, LENGTHS, LENGTH_STEPS, SCALE_STEPS, SPECS, STEPS_PER_BAR, snapToKey, type Instrument, type Key } from "./theory.ts";
import { checkPart } from "./validator.ts";
import type { Part, Step } from "./schema.ts";

// Semitones from one tonic to the other, the short way. A tritone goes up from C to F and down from Gb to B,
// so moving to a key and back always lands where it started.
export function keyShift(from: Key, to: Key): number {
  const d = (((to.tonic - from.tonic) % 12) + 12) % 12;
  return d > 6 || (d === 6 && from.tonic >= 6) ? d - 12 : d;
}

export function transposePitch(pitch: number, from: Key, to: Key): number {
  const snapped = snapToKey(pitch, from);
  const rel = snapped - from.tonic;
  const octave = Math.floor(rel / 12);
  const degree = SCALE_STEPS[from.mode].indexOf(rel - octave * 12);
  return from.tonic + keyShift(from, to) + octave * 12 + SCALE_STEPS[to.mode][degree];
}

// The whole part moves together. If that leaves notes outside the instrument's range, the whole part moves an
// octave when that fits every note, and only the notes that still don't fit move on their own.
export function transposePart(part: Part, from: Key, to: Key): Part {
  if (part.instrument === "drums") return { ...part, steps: part.steps.map((s) => ({ ...s })) };
  const { low, high } = SPECS[part.instrument];
  let pitches = part.steps.map((s) => transposePitch(s.pitch, from, to));
  const fits = (ps: number[]) => ps.every((p) => p >= low && p <= high);
  if (!fits(pitches)) {
    const moved = [-12, 12].map((o) => pitches.map((p) => p + o)).find(fits);
    if (moved) pitches = moved;
    else
      pitches = pitches.map((p) => {
        while (p < low) p += 12;
        while (p > high) p -= 12;
        return p;
      });
  }
  return { ...part, steps: part.steps.map((s, k) => ({ ...s, pitch: pitches[k] })) };
}

// Every part in the new key. The checker then runs on each part against the others, as after any edit, so a new
// semitone rub on a beat (a major key has them where a minor key doesn't) is moved. A part the checker would turn
// down keeps the plain transposition, which is already in key and in range.
export function transposeBand(parts: Record<Instrument, Part>, from: Key, to: Key): { parts: Record<Instrument, Part>; fixes: string[] } {
  const out = Object.fromEntries(INSTRUMENTS.map((i) => [i, transposePart(parts[i], from, to)])) as Record<Instrument, Part>;
  const fixes: string[] = [];
  for (const i of INSTRUMENTS) {
    if (i === "drums") continue;
    const others: Partial<Record<Instrument, Part>> = { ...out };
    delete others[i];
    const check = checkPart(JSON.stringify({ reply: "", ...out[i] }), i, { key: to, others });
    if (check.part && check.part.bars === out[i].bars) {
      out[i] = check.part;
      fixes.push(...check.changes.map((c) => c.message));
    }
  }
  return { parts: out, fixes };
}

// A part made exactly `bars` long: the first bars of a longer part, or a shorter part repeated.
// If the first bars are empty, the cut starts at the first bar with notes, so a player never goes silent.
export function resizePart(part: Part, bars: number): Part {
  if (part.bars === bars) return { ...part, steps: part.steps.map((s) => ({ ...s })) };
  const span = bars * STEPS_PER_BAR;
  let steps: Step[] = [];
  if (bars < part.bars) {
    const first = Math.min(...part.steps.map((s) => s.index));
    const from = part.steps.length && first >= span ? Math.floor(first / span) * span : 0;
    steps = part.steps.filter((s) => s.index >= from && s.index < from + span).map((s) => ({ ...s, index: s.index - from }));
  } else {
    const loop = part.bars * STEPS_PER_BAR;
    for (let at = 0; at < span; at += loop) for (const s of part.steps) steps.push({ ...s, index: s.index + at });
  }
  // A note cut at the end of a shorter loop stops there.
  for (const s of steps) {
    let k = LENGTHS.indexOf(s.length);
    while (s.index + LENGTH_STEPS[s.length] > span && k > 0) s.length = LENGTHS[--k];
  }
  steps.sort((a, b) => a.index - b.index || a.pitch - b.pitch);
  return { instrument: part.instrument, bars, steps };
}
