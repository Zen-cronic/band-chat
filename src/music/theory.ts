// Keys, scales, instrument ranges and the step grid shared by the engine, the validator and the prompts.

export const STEPS_PER_BAR = 16;
export const MAX_BARS = 4;
// Loop lengths the band can play, in bars. A part is 1, 2 or 4 bars long.
export const LOOP_LENGTHS = [1, 2, 4] as const;
export type LoopLength = (typeof LOOP_LENGTHS)[number];
export const MAX_STEPS = STEPS_PER_BAR * MAX_BARS;

export type Instrument = "drums" | "bass" | "keys" | "lead";
export const INSTRUMENTS: Instrument[] = ["drums", "bass", "keys", "lead"];

export type Mode = "major" | "minor";
export interface Key {
  tonic: number; // pitch class, 0 = C
  mode: Mode;
}

const NOTE_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
export const SCALE_STEPS: Record<Mode, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
};

export const LENGTHS = ["sixteenth", "eighth", "quarter", "half", "whole"] as const;
export type NoteLength = (typeof LENGTHS)[number];
export const LENGTH_STEPS: Record<NoteLength, number> = { sixteenth: 1, eighth: 2, quarter: 4, half: 8, whole: 16 };

export const VELOCITIES = ["faint", "soft", "medium", "loud"] as const;
export type Velocity = (typeof VELOCITIES)[number];
export const VELOCITY_GAIN: Record<Velocity, number> = { faint: 0.28, soft: 0.45, medium: 0.7, loud: 0.95 };

// General MIDI drum numbers 36-51. Every one maps to a sound in the kit.
export const DRUM_SOUNDS: Record<number, string> = {
  36: "kick",
  37: "rim click",
  38: "snare",
  39: "clap",
  40: "snare (second)",
  41: "low tom",
  42: "closed hi-hat",
  43: "low tom (second)",
  44: "pedal hi-hat",
  45: "mid tom",
  46: "open hi-hat",
  47: "mid tom (second)",
  48: "high tom",
  49: "crash",
  50: "high tom (second)",
  51: "ride",
};
export const DRUM_PITCHES = Object.keys(DRUM_SOUNDS).map(Number);

export interface InstrumentSpec {
  low: number;
  high: number;
  maxVoices: number; // notes that may start on the same step
  minOnsetsPerBar: number; // steps with at least one note, per bar
  maxOnsetsPerBar: number;
}

export const SPECS: Record<Instrument, InstrumentSpec> = {
  drums: { low: 36, high: 51, maxVoices: 4, minOnsetsPerBar: 2, maxOnsetsPerBar: 16 },
  bass: { low: 28, high: 55, maxVoices: 1, minOnsetsPerBar: 1, maxOnsetsPerBar: 12 },
  keys: { low: 48, high: 84, maxVoices: 4, minOnsetsPerBar: 1, maxOnsetsPerBar: 12 },
  lead: { low: 60, high: 96, maxVoices: 1, minOnsetsPerBar: 1, maxOnsetsPerBar: 12 },
};

export function noteName(midi: number): string {
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

// The keys the band can play in: every major and minor key, with the flat names keyName uses.
export const KEYS: Key[] = (["major", "minor"] as Mode[]).flatMap((mode) => NOTE_NAMES.map((_, tonic) => ({ tonic, mode })));

export function keyName(key: Key): string {
  return `${NOTE_NAMES[key.tonic]} ${key.mode}`;
}

export function parseKeyName(text: string): Key | undefined {
  const m = /^\s*([A-Ga-g])([#b]?)\s*(major|minor|maj|min|m)?\s*$/.exec(text);
  if (!m) return undefined;
  const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  let tonic = base[m[1].toUpperCase()];
  if (m[2] === "#") tonic += 1;
  if (m[2] === "b") tonic -= 1;
  const mode: Mode = !m[3] || m[3] === "major" || m[3] === "maj" ? "major" : "minor";
  return { tonic: (tonic + 12) % 12, mode };
}

export function sameKey(a: Key, b: Key): boolean {
  return a.tonic === b.tonic && a.mode === b.mode;
}

export function inKey(midi: number, key: Key): boolean {
  const pc = (((midi - key.tonic) % 12) + 12) % 12;
  return SCALE_STEPS[key.mode].includes(pc);
}

// Nearest in-key pitch; a tie goes down, so a snap never jumps out of a low range.
export function snapToKey(midi: number, key: Key): number {
  if (inKey(midi, key)) return midi;
  for (let d = 1; d <= 6; d++) {
    if (inKey(midi - d, key)) return midi - d;
    if (inKey(midi + d, key)) return midi + d;
  }
  return midi;
}

export function pitchesInKey(instrument: Instrument, key: Key): number[] {
  if (instrument === "drums") return DRUM_PITCHES;
  const { low, high } = SPECS[instrument];
  const out: number[] = [];
  for (let p = low; p <= high; p++) if (inKey(p, key)) out.push(p);
  return out;
}

export function secondsPerBar(tempo: number): number {
  return (60 / tempo) * 4;
}
