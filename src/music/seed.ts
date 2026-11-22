// The jam the band starts with: D minor, 92 BPM, a 2-bar loop (D minor to B flat).

import type { Key, Instrument } from "./theory.ts";
import type { Part, Step } from "./schema.ts";

export const SEED_KEY: Key = { tonic: 2, mode: "minor" };
export const SEED_TEMPO = 92;
export const LOOP_BARS = 2;

const n = (index: number, pitch: number, length: Step["length"] = "eighth", velocity: Step["velocity"] = "medium"): Step => ({
  index,
  pitch,
  length,
  velocity,
});

const hats = [0, 2, 4, 6, 8, 10, 12, 14].map((i) => n(i, 42, "sixteenth", i % 4 === 0 ? "medium" : "soft"));

export const SEED_PARTS: Record<Instrument, Part> = {
  drums: {
    instrument: "drums",
    bars: 1,
    steps: [n(0, 36, "eighth", "loud"), n(8, 36, "eighth", "loud"), n(10, 36, "eighth", "medium"), n(4, 38, "eighth", "loud"), n(12, 38, "eighth", "loud"), ...hats].sort(
      (a, b) => a.index - b.index || a.pitch - b.pitch,
    ),
  },
  bass: {
    instrument: "bass",
    bars: 2,
    steps: [n(0, 38, "quarter", "loud"), n(6, 38), n(10, 45), n(12, 41, "quarter"), n(16, 34, "quarter", "loud"), n(22, 34), n(26, 41), n(28, 46, "quarter")],
  },
  keys: {
    instrument: "keys",
    bars: 2,
    steps: [
      ...[62, 65, 69].map((p) => n(0, p, "half", "soft")),
      ...[62, 65, 69].map((p) => n(10, p, "eighth", "soft")),
      ...[58, 62, 65].map((p) => n(16, p, "half", "soft")),
      ...[58, 62, 65].map((p) => n(26, p, "eighth", "soft")),
    ],
  },
  lead: {
    instrument: "lead",
    bars: 2,
    steps: [n(4, 69), n(6, 72), n(8, 74, "quarter"), n(14, 72), n(20, 70, "quarter"), n(24, 69), n(26, 65), n(29, 69, "eighth", "soft")],
  },
};

export interface Member {
  instrument: Instrument;
  name: string;
  animal: string;
  role: string; // shown under the name
}

export const BAND: Member[] = [
  { instrument: "drums", name: "Gus", animal: "bear", role: "Drums" },
  { instrument: "bass", name: "Nell", animal: "cat", role: "Bass" },
  { instrument: "keys", name: "Otis", animal: "rabbit", role: "Keys" },
  { instrument: "lead", name: "Wren", animal: "bird", role: "Melody" },
];
