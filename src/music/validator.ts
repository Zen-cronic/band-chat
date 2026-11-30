// Deterministic checks for everything a model writes. The model proposes, this code decides.
// Every repair is logged in plain words so the chat can show what was changed and why.

import {
  DRUM_PITCHES,
  INSTRUMENTS,
  LENGTHS,
  LENGTH_STEPS,
  MAX_BARS,
  SPECS,
  STEPS_PER_BAR,
  VELOCITIES,
  inKey,
  keyName,
  parseKeyName,
  sameKey,
  secondsPerBar,
  snapToKey,
  type Instrument,
  type Key,
  type NoteLength,
  type Velocity,
} from "./theory.ts";
import {
  ENERGIES,
  SECTION_NAMES,
  type Arrangement,
  type Energy,
  type Part,
  type Section,
  type SectionName,
  type Step,
} from "./schema.ts";

export type ChangeKind =
  | "key"
  | "range"
  | "grid"
  | "bars"
  | "length"
  | "voices"
  | "clash"
  | "density"
  | "kit"
  | "duplicate"
  | "format";

export interface Change {
  kind: ChangeKind;
  count: number;
  message: string;
}

export interface PartCheck {
  status: "ok" | "fixed" | "rejected";
  part?: Part;
  reply: string;
  changes: Change[];
  reason?: string;
  notesIn: number;
  notesChanged: number; // moved, shortened or dropped
}

export interface PartContext {
  key: Key;
  others: Partial<Record<Instrument, Part>>;
}

const MAX_CHANGED_SHARE = 0.5;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Model-written chat lines follow the UI's house style: short, no middle dots, no semicolons, no emoji.
export function cleanReply(text: unknown, fallback: string, max = 90): string {
  if (typeof text !== "string") return fallback;
  const cleaned = text
    .replace(/\s*[\u00B7\u2022;]\s*/g, ", ")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return fallback;
  if (cleaned.length <= max) return cleaned;
  // Too long: keep whole sentences, or else whole words, and end with a full stop. Never half a word.
  const head = cleaned.slice(0, max);
  const end = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  if (end > max / 3) return head.slice(0, end + 1);
  return `${head.slice(0, head.lastIndexOf(" ")).replace(/[,\s]+$/, "")}.`;
}

function parse(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
}

// Strong steps are the beats: 0, 4, 8, 12 in each bar.
const strength = (index: number) => (index % 4 === 0 ? 3 : index % 2 === 0 ? 2 : 1);

export function soundingAt(part: Part, index: number): number[] {
  const loop = part.bars * STEPS_PER_BAR;
  const at = index % loop;
  return part.steps
    .filter((s) => {
      const end = s.index + LENGTH_STEPS[s.length];
      return (at >= s.index && at < end) || (end > loop && at < end - loop);
    })
    .map((s) => s.pitch);
}

export const clashes = (a: number, b: number) => {
  const iv = Math.abs(a - b) % 12;
  return iv === 1 || iv === 11;
};

export function checkPart(raw: unknown, instrument: Instrument, ctx: PartContext): PartCheck {
  const fallbackReply = "Here's my new part.";
  const data = parse(raw) as Record<string, unknown> | undefined;
  const reject = (reason: string, notesIn = 0): PartCheck => ({
    status: "rejected",
    reply: fallbackReply,
    changes: [],
    reason,
    notesIn,
    notesChanged: notesIn,
  });

  if (!data || typeof data !== "object") return reject("The answer wasn't readable as a part.");
  if (data.instrument !== undefined && data.instrument !== instrument) {
    return reject(`The answer was a ${String(data.instrument)} part, not ${instrument}.`);
  }
  if (!Array.isArray(data.steps)) return reject("The answer had no notes in it.");

  const spec = SPECS[instrument];
  const tally = new Map<ChangeKind, number>();
  const note = (kind: ChangeKind, n = 1) => tally.set(kind, (tally.get(kind) ?? 0) + n);
  const touched = new Set<number>(); // input positions that were moved, shortened or dropped
  const repeats = new Set<number>(); // exact repeats of a note already there (the model wrote a step twice)

  const rawSteps = data.steps as unknown[];
  const notesIn = rawSteps.length;
  let bars = Number.isInteger(data.bars) ? (data.bars as number) : 1;
  if (bars < 1 || bars > MAX_BARS) {
    bars = MAX_BARS;
    note("bars");
  }
  // Loops are 1, 2 or 4 bars long.
  if (bars === 3) {
    bars = 4;
    note("bars");
  }
  // A 1-bar part with notes in bar 2 really meant 2 bars.
  const maxIndex = Math.max(-1, ...rawSteps.map((s) => Number((s as Step)?.index)).filter(Number.isFinite));
  if (bars === 1 && maxIndex >= STEPS_PER_BAR && maxIndex < 2 * STEPS_PER_BAR) {
    bars = 2;
    note("bars");
  }
  const loop = bars * STEPS_PER_BAR;

  type Working = Step & { from: number };
  let steps: Working[] = [];
  rawSteps.forEach((value, i) => {
    const s = value as Partial<Step> | null;
    if (!s || typeof s !== "object" || !Number.isFinite(s.index) || !Number.isFinite(s.pitch)) {
      note("format");
      touched.add(i);
      return;
    }
    let index = Math.round(s.index as number);
    if (index !== s.index) touched.add(i);
    if (index < 0 || index >= loop) {
      note("grid");
      touched.add(i);
      return;
    }
    let pitch = Math.round(s.pitch as number);
    if (instrument === "drums") {
      if (!DRUM_PITCHES.includes(pitch)) {
        pitch = [...DRUM_PITCHES].sort((a, b) => Math.abs(a - pitch) - Math.abs(b - pitch) || a - b)[0];
        note("kit");
        touched.add(i);
      }
    } else {
      if (pitch < spec.low || pitch > spec.high) {
        while (pitch < spec.low) pitch += 12;
        while (pitch > spec.high) pitch -= 12;
        note("range");
        touched.add(i);
      }
      if (!inKey(pitch, ctx.key)) {
        pitch = snapToKey(pitch, ctx.key);
        if (pitch > spec.high) pitch -= 12;
        if (pitch < spec.low) pitch += 12;
        note("key");
        touched.add(i);
      }
    }
    let length = s.length as NoteLength;
    if (!LENGTHS.includes(length)) {
      length = "eighth";
      note("format");
    }
    // Shorten a note that runs past the end of the loop.
    while (index + LENGTH_STEPS[length] > loop && length !== "sixteenth") {
      length = LENGTHS[LENGTHS.indexOf(length) - 1];
      touched.add(i);
      note("length");
    }
    const velocity: Velocity = VELOCITIES.includes(s.velocity as Velocity) ? (s.velocity as Velocity) : "medium";
    steps.push({ index, pitch, length, velocity, from: i });
  });

  // Same pitch twice on one step.
  const seen = new Set<string>();
  steps = steps.filter((s) => {
    const k = `${s.index}:${s.pitch}`;
    if (seen.has(k)) {
      note("duplicate");
      touched.add(s.from);
      repeats.add(s.from);
      return false;
    }
    seen.add(k);
    return true;
  });

  // Too many notes starting on one step.
  const byIndex = new Map<number, Working[]>();
  for (const s of steps) byIndex.set(s.index, [...(byIndex.get(s.index) ?? []), s]);
  for (const group of byIndex.values()) {
    if (group.length <= spec.maxVoices) continue;
    // Bass keeps its lowest note, the melody its highest, keys and drums their lowest four.
    const keep = [...group].sort((a, b) => (instrument === "lead" ? b.pitch - a.pitch : a.pitch - b.pitch));
    const drop = keep.slice(spec.maxVoices);
    for (const d of drop) {
      steps.splice(steps.indexOf(d), 1);
      touched.add(d.from);
      note("voices");
    }
  }

  // Keys: two notes a minor second or minor ninth apart on a beat, the higher one goes.
  if (instrument === "keys") {
    for (const s of [...steps]) {
      if (s.index % 4 !== 0) continue;
      const lower = steps.some((o) => o !== s && o.index === s.index && o.pitch < s.pitch && [1, 13].includes(s.pitch - o.pitch));
      if (lower) {
        steps.splice(steps.indexOf(s), 1);
        touched.add(s.from);
        note("voices");
      }
    }
  }

  // A semitone rub against another band member on a beat: move to the nearest in-key note that fits.
  if (instrument !== "drums") {
    for (const s of steps) {
      if (s.index % 4 !== 0) continue;
      const against = INSTRUMENTS.filter((i) => i !== instrument && i !== "drums")
        .map((i) => ctx.others[i])
        .filter((p): p is Part => !!p)
        .flatMap((p) => soundingAt(p, s.index));
      if (!against.some((o) => clashes(s.pitch, o))) continue;
      const candidates = [-1, 1, -2, 2, -3, 3, -4, 4]
        .map((d) => s.pitch + d)
        .filter((p) => p >= spec.low && p <= spec.high && inKey(p, ctx.key) && !against.some((o) => clashes(p, o)));
      if (candidates.length) {
        s.pitch = candidates[0];
        touched.add(s.from);
        note("clash");
      }
    }
  }

  // Too busy: thin the weakest positions first, bar by bar.
  for (let bar = 0; bar < bars; bar++) {
    const inBar = () => steps.filter((s) => Math.floor(s.index / STEPS_PER_BAR) === bar);
    const onsets = () => new Set(inBar().map((s) => s.index)).size;
    while (onsets() > spec.maxOnsetsPerBar) {
      const weakest = [...new Set(inBar().map((s) => s.index))].sort(
        (a, b) => strength(a) - strength(b) || b - a,
      )[0];
      for (const s of inBar().filter((x) => x.index === weakest)) {
        steps.splice(steps.indexOf(s), 1);
        touched.add(s.from);
        note("density");
      }
    }
  }

  // An empty second bar: make it a 1-bar loop.
  if (bars === 2 && steps.length && steps.every((s) => s.index < STEPS_PER_BAR)) {
    bars = 1;
    note("bars");
  }

  const onsetsTotal = new Set(steps.map((s) => s.index)).size;
  if (onsetsTotal < spec.minOnsetsPerBar) {
    return reject("Nothing playable was left after the checks.", notesIn);
  }
  // Dropping a repeated note changes nothing you can hear, so repeats don't count toward the limit.
  // (notesChanged still counts them.)
  const audible = [...touched].filter((i) => !repeats.has(i)).length;
  const distinct = notesIn - repeats.size;
  if (distinct > 0 && audible / distinct > MAX_CHANGED_SHARE) {
    return reject(`Too much had to change (${audible} of ${distinct} notes).`, notesIn);
  }

  steps.sort((a, b) => a.index - b.index || a.pitch - b.pitch);
  const part: Part = { instrument, bars, steps: steps.map(({ from: _from, ...s }) => s) };
  const k = keyName(ctx.key);
  const messages: Record<ChangeKind, (n: number) => string> = {
    key: (n) => `Moved ${plural(n, "note")} into ${k}`,
    range: (n) => `Moved ${plural(n, "note")} by an octave to fit the ${instrument === "lead" ? "melody" : instrument}'s range`,
    grid: (n) => `Dropped ${plural(n, "note")} outside the loop`,
    bars: () => `Set the loop to ${plural(bars, "bar")}`,
    length: (n) => `Shortened ${plural(n, "note")} that ran past the loop`,
    voices: (n) => `Dropped ${plural(n, "note")} from crowded or clashing chords`,
    clash: (n) => `Moved ${plural(n, "note")} that rubbed against the band`,
    density: (n) => `Dropped ${plural(n, "note")} so it isn't too busy`,
    kit: (n) => `Swapped ${plural(n, "hit")} to the nearest drum in the kit`,
    duplicate: (n) => `Removed ${plural(n, "repeated note")}`,
    format: (n) => `Filled in ${plural(n, "missing detail")}`,
  };
  const changes = [...tally.entries()].map(([kind, count]) => ({ kind, count, message: messages[kind](count) }));
  return {
    status: changes.length ? "fixed" : "ok",
    part,
    reply: cleanReply(data.reply, fallbackReply),
    changes,
    notesIn,
    notesChanged: touched.size,
  };
}

// Arrangement check: the Producer may suggest structure, but the song keeps the band's key and tempo.

export interface ArrangementCheck {
  status: "ok" | "fixed" | "rejected";
  arrangement?: Arrangement;
  changes: Change[];
  reason?: string;
  seconds: number;
}

export const MIN_SONG_SECONDS = 45;
export const MAX_SONG_SECONDS = 120;
export const MIN_SECTIONS = 3;
export const MAX_SECTIONS = 6;

export function checkArrangement(raw: unknown, jam: { key: Key; tempo: number; loopBars: number }): ArrangementCheck {
  const data = parse(raw) as Record<string, unknown> | undefined;
  const reject = (reason: string): ArrangementCheck => ({ status: "rejected", changes: [], reason, seconds: 0 });
  if (!data || typeof data !== "object") return reject("The answer wasn't readable as a song plan.");
  if (!Array.isArray(data.sections)) return reject("The song plan had no sections.");

  const changes: Change[] = [];
  const add = (kind: ChangeKind, message: string, count = 1) => changes.push({ kind, count, message });
  const jamKey = keyName(jam.key);

  const suggested = typeof data.key === "string" ? parseKeyName(data.key) : undefined;
  if (!suggested || !sameKey(suggested, jam.key)) {
    add("key", `Kept your key, ${jamKey}${typeof data.key === "string" && data.key ? ` (the plan said ${data.key})` : ""}`);
  }
  if (data.tempo !== jam.tempo) {
    add("format", `Kept your tempo, ${jam.tempo} BPM${Number.isFinite(data.tempo) ? ` (the plan said ${data.tempo})` : ""}`);
  }

  let dropped = 0;
  let sections: Section[] = [];
  for (const value of data.sections as unknown[]) {
    const s = value as Partial<Section> | null;
    const instruments = Array.isArray(s?.instruments)
      ? [...new Set(s.instruments.filter((m): m is Instrument => INSTRUMENTS.includes(m as Instrument)))]
      : [];
    if (!s || !SECTION_NAMES.includes(s.name as SectionName) || instruments.length === 0) {
      dropped++;
      continue;
    }
    sections.push({
      name: s.name as SectionName,
      bars: Number.isFinite(s.bars) ? (s.bars as number) : 4,
      instruments,
      energy: ENERGIES.includes(s.energy as Energy) ? (s.energy as Energy) : "medium",
      fill: s.fill === true,
    });
  }
  if (dropped) add("format", `Dropped ${plural(dropped, "section")} with no one playing`, dropped);
  if (sections.length < MIN_SECTIONS) return reject(`The plan had ${plural(sections.length, "usable section")}, it needs ${MIN_SECTIONS}.`);
  if (sections.length > MAX_SECTIONS) {
    const extra = sections.length - MAX_SECTIONS;
    sections = [...sections.slice(0, MAX_SECTIONS - 1), sections[sections.length - 1]];
    add("density", `Trimmed ${plural(extra, "section")} to keep the song short`, extra);
  }

  // Sections are whole loops long.
  let roundedAny = false;
  const toLoops = (bars: number) => Math.max(jam.loopBars, Math.round(bars / jam.loopBars) * jam.loopBars);
  for (const s of sections) {
    const fixed = Math.min(16, toLoops(s.bars));
    if (fixed !== s.bars) roundedAny = true;
    s.bars = fixed;
  }
  if (roundedAny) add("grid", `Rounded section lengths to whole ${jam.loopBars}-bar loops`);

  const barSec = secondsPerBar(jam.tempo);
  const total = () => sections.reduce((n, s) => n + s.bars, 0) * barSec;
  const before = total();
  let guard = 0;
  while (total() < MIN_SONG_SECONDS && guard++ < 64) {
    const s = sections.filter((x) => x.bars < 16).sort((a, b) => a.bars - b.bars)[0];
    if (!s) break;
    s.bars += jam.loopBars;
  }
  while (total() > MAX_SONG_SECONDS && guard++ < 128) {
    const s = sections.filter((x) => x.bars > jam.loopBars).sort((a, b) => b.bars - a.bars)[0];
    if (!s) break;
    s.bars -= jam.loopBars;
  }
  if (Math.round(total()) !== Math.round(before)) {
    add("length", `Changed the length from ${Math.round(before)} to ${Math.round(total())} seconds`);
  }

  const title = cleanReply(data.title, "Untitled jam").replace(/\.\.\.$/, "").slice(0, 40);
  const arrangement: Arrangement = {
    title,
    key: jamKey,
    tempo: jam.tempo,
    sections,
    reply: cleanReply(data.reply, "Here's a full song from your jam.", 280),
  };
  return { status: changes.length ? "fixed" : "ok", arrangement, changes, seconds: Math.round(total()) };
}
