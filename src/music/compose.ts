// The composer: code, not a model, writes every note.
// It takes a band member's current part and an edit (which way to move five settings) and
// returns the new part. Each setting moves its own measurable feature the asked way:
//   density    -> notes a bar           register   -> mean pitch (drums: higher or lower kit pieces)
//   swing      -> share of notes off the beat     brightness -> how hard the notes are played
//   mood       -> the shape of the line (rising, falling, smoother, shorter), without moving the four above
// A seed (from the message and the take) picks among equally good choices, so two requests never
// have to sound the same.

import { checkPart, clashes, soundingAt } from "./validator.ts";
import { meanPitch, offbeatShare, onsetsPerBar } from "./analysis.ts";
import {
  INSTRUMENTS,
  LENGTH_STEPS,
  SPECS,
  STEPS_PER_BAR,
  VELOCITIES,
  VELOCITY_GAIN,
  inKey,
  pitchesInKey,
  type Instrument,
  type Key,
  type NoteLength,
  type Velocity,
} from "./theory.ts";
import type { Part, Step } from "./schema.ts";

export const SETTINGS = ["density", "register", "swing", "brightness"] as const;
export type Setting = (typeof SETTINGS)[number];
export const MOODS = ["unchanged", "happy", "sad", "calm", "tense", "dreamy"] as const;
export type Mood = (typeof MOODS)[number];
export const LEVELS = [-2, -1, 0, 1, 2] as const;
export type Level = (typeof LEVELS)[number];

export interface Edit {
  density: Level;
  register: Level;
  swing: Level;
  brightness: Level;
  mood: Mood;
}

export const NO_EDIT: Edit = { density: 0, register: 0, swing: 0, brightness: 0, mood: "unchanged" };

// Small seeded random numbers, so the same message and take always give the same part.
export function seedFrom(text: string, take = 1): number {
  let h = 2166136261 ^ take;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rand = () => number;
const shuffle = <T>(xs: T[], r: Rand): T[] => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const loopLen = (p: Part) => p.bars * STEPS_PER_BAR;
const clone = (p: Part): Part => ({ ...p, steps: p.steps.map((s) => ({ ...s })) });
const sortSteps = (p: Part) => p.steps.sort((a, b) => a.index - b.index || a.pitch - b.pitch);
const onsets = (p: Part) => [...new Set(p.steps.map((s) => s.index))].sort((a, b) => a - b);
const mono = (i: Instrument) => SPECS[i].maxVoices === 1;
const beatStrength = (i: number) => (i % 4 === 0 ? 3 : i % 2 === 0 ? 2 : 1);

// Fit a length so the note ends inside the loop and (for one-note-at-a-time parts) before the next note.
function fitLengths(p: Part) {
  sortSteps(p);
  const ons = onsets(p);
  for (const s of p.steps) {
    const next = mono(p.instrument) ? ons.find((o) => o > s.index) ?? loopLen(p) : loopLen(p);
    const room = Math.min(next, loopLen(p)) - s.index;
    let len = s.length;
    const order: NoteLength[] = ["whole", "half", "quarter", "eighth", "sixteenth"];
    let k = order.indexOf(len);
    while (LENGTH_STEPS[len] > room && k < order.length - 1) len = order[++k];
    s.length = len;
  }
}

// In-key pitches for this instrument, and moving by scale steps within them.
function scale(instrument: Instrument, key: Key) {
  return pitchesInKey(instrument, key);
}
function scaleMove(pitch: number, steps: number, pool: number[]): number | undefined {
  let at = pool.indexOf(pitch);
  if (at < 0) at = pool.findIndex((p) => p >= pitch);
  if (at < 0) return undefined;
  const to = at + steps;
  return to >= 0 && to < pool.length ? pool[to] : undefined;
}

// Density: add notes in empty spots, or take out the weakest ones.
function density(p: Part, level: number, key: Key, r: Rand) {
  if (!level) return;
  const spec = SPECS[p.instrument];
  const len = loopLen(p);
  const perBar = onsets(p).length / p.bars;
  const count = Math.abs(level) * Math.max(1, Math.round(perBar * 0.35)) * p.bars;
  if (level > 0) {
    const room = spec.maxOnsetsPerBar * p.bars - onsets(p).length;
    const taken = new Set(onsets(p));
    // Eighth-note spots first, then sixteenths. Seeded order within each.
    const free = (pred: (i: number) => boolean) => shuffle([...Array(len).keys()].filter((i) => !taken.has(i) && pred(i)), r);
    const spots = [...free((i) => i % 2 === 0), ...free((i) => i % 2 === 1)].slice(0, Math.min(count, room));
    const pool = scale(p.instrument, key);
    for (const at of spots) {
      const prev = [...p.steps].filter((s) => s.index < at).pop() ?? p.steps[p.steps.length - 1];
      if (p.instrument === "drums") {
        p.steps.push({ index: at, pitch: at % 2 === 0 ? 42 : 38, length: "sixteenth", velocity: at % 2 === 0 ? "soft" : "soft" });
      } else if (p.instrument === "keys") {
        const chord = p.steps.filter((s) => s.index === prev.index);
        for (const c of chord) p.steps.push({ index: at, pitch: c.pitch, length: "eighth", velocity: c.velocity });
      } else {
        // A neighbour of the note before it: one scale step up or down.
        const step = r() < 0.5 ? -1 : 1;
        const pitch = scaleMove(prev.pitch, step, pool) ?? scaleMove(prev.pitch, -step, pool) ?? prev.pitch;
        p.steps.push({ index: at, pitch, length: "eighth", velocity: prev.velocity });
      }
      taken.add(at);
    }
  } else {
    const keepMin = spec.minOnsetsPerBar * p.bars;
    const removable = onsets(p)
      .filter((i) => i % STEPS_PER_BAR !== 0) // keep each bar's downbeat
      .sort((a, b) => beatStrength(a) - beatStrength(b) || r() - 0.5);
    const n = Math.min(count, Math.max(0, onsets(p).length - keepMin), removable.length);
    const drop = new Set(removable.slice(0, n));
    p.steps = p.steps.filter((s) => !drop.has(s.index));
    // Longer notes fill the space that opened up.
    for (const s of p.steps) if (s.length === "sixteenth") s.length = "eighth";
  }
}

// Register: move notes up or down by scale steps (an octave at level 2). Drums swap kit pieces.
const DRUM_UP: Record<number, number> = { 36: 36, 41: 45, 43: 47, 45: 48, 47: 50, 48: 50, 42: 46, 44: 42, 38: 38, 40: 38, 37: 37, 39: 39 };
const DRUM_DOWN: Record<number, number> = { 51: 42, 49: 42, 46: 42, 50: 48, 48: 45, 47: 43, 45: 41, 44: 42 };
function register(p: Part, level: number, key: Key, r: Rand) {
  if (!level) return;
  if (p.instrument === "drums") {
    let moved = 0;
    for (const s of p.steps) {
      const to = level > 0 ? DRUM_UP[s.pitch] : DRUM_DOWN[s.pitch];
      if (to !== undefined && to !== s.pitch) {
        // Level 1 moves the off-beat hats only; level 2 moves every piece it can.
        if (Math.abs(level) === 1 && s.pitch === 42 && s.index % 4 === 0) continue;
        s.pitch = to;
        moved++;
      }
    }
    if (!moved || Math.abs(level) === 2) {
      // Nothing left to swap: trade some hats for low toms (down) or for the ride (up).
      const hats = shuffle(p.steps.filter((s) => (level > 0 ? s.pitch === 42 || s.pitch === 36 && s.index % 8 !== 0 : s.pitch === 42 || s.pitch === 46)), r);
      for (const s of hats.slice(0, Math.max(1, Math.ceil(hats.length / 2)))) s.pitch = level > 0 ? 51 : 41;
    }
    dedupe(p);
    return;
  }
  const pool = scale(p.instrument, key);
  const by = Math.abs(level) === 2 ? 7 : 2; // a third, or an octave
  // A chord moves as one block, so its shape (and its spacing) stays the same.
  for (const at of onsets(p)) {
    const group = p.steps.filter((s) => s.index === at);
    for (const amount of [by, Math.ceil(by / 2), 1]) {
      const to = group.map((s) => scaleMove(s.pitch, Math.sign(level) * amount, pool));
      if (to.every((x) => x !== undefined)) {
        group.forEach((s, k) => (s.pitch = to[k]!));
        break;
      }
    }
  }
  dedupe(p);
}

// Keep the composer's own notes clear of the checks: no minor second inside a chord on a beat,
// and no semitone rub against another member on a beat. Notes move to the nearest in-key pitch,
// leaning the way the register setting asked.
function avoidClashes(p: Part, key: Key, others: Partial<Record<Instrument, Part>>, lean: number) {
  if (p.instrument === "drums") return;
  const spec = SPECS[p.instrument];
  const against = INSTRUMENTS.filter((i) => i !== p.instrument && i !== "drums")
    .map((i) => others[i])
    .filter((o): o is Part => !!o);
  const order = lean < 0 ? [-1, 1, -2, 2, -3, 3, -4, 4] : [1, -1, 2, -2, 3, -3, 4, -4];
  for (const s of [...p.steps].sort((a, b) => (lean < 0 ? a.pitch - b.pitch : b.pitch - a.pitch))) {
    if (s.index % 4 !== 0) continue;
    const sounding = against.flatMap((o) => soundingAt(o, s.index));
    const chord = p.steps.filter((o) => o !== s && o.index === s.index).map((o) => o.pitch);
    const bad = (x: number) =>
      sounding.some((o) => clashes(x, o)) || chord.some((o) => clashes(x, o) || x === o);
    if (!bad(s.pitch)) continue;
    const to = order.map((d) => s.pitch + d).find((x) => x >= spec.low && x <= spec.high && inKey(x, key) && !bad(x));
    if (to !== undefined) s.pitch = to;
    else p.steps.splice(p.steps.indexOf(s), 1);
  }
}

function dedupe(p: Part) {
  const seen = new Set<string>();
  p.steps = p.steps.filter((s) => {
    const k = `${s.index}:${s.pitch}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// Swing: push notes off the beat (bouncier), or pull them onto it (straighter).
function swing(p: Part, level: number, r: Rand) {
  if (!level) return;
  const len = loopLen(p);
  const occupied = (i: number, pitch: number) => p.steps.some((s) => s.index === i && (mono(p.instrument) || s.pitch === pitch));
  if (level > 0) {
    const protect = (s: Step) => s.index % STEPS_PER_BAR === 0 || (p.instrument === "drums" && (s.pitch === 38 || s.pitch === 39));
    const onBeat = shuffle(p.steps.filter((s) => s.index % 4 === 0 && !protect(s)), r);
    const n = Math.max(1, Math.ceil(onBeat.length * 0.34 * Math.abs(level)));
    let moved = 0;
    for (const s of onBeat.slice(0, n)) {
      const to = [s.index + 2, s.index + 3, s.index - 1].find((i) => i >= 0 && i < len && !occupied(i, s.pitch));
      if (to !== undefined) {
        s.index = to;
        moved++;
      }
    }
    // Always add some lift: a ghost note just before a beat.
    const ghosts = Math.abs(level) + (moved ? 0 : 1);
    const spots = shuffle([...Array(len).keys()].filter((i) => i % 4 === 3 && !p.steps.some((s) => s.index === i)), r).slice(0, ghosts);
    const room = SPECS[p.instrument].maxOnsetsPerBar * p.bars - onsets(p).length;
    for (const at of spots.slice(0, Math.max(0, room))) {
      const prev = [...p.steps].sort((a, b) => a.index - b.index).filter((s) => s.index < at).pop() ?? p.steps[0];
      p.steps.push({ index: at, pitch: p.instrument === "drums" ? 38 : prev.pitch, length: "sixteenth", velocity: "soft" });
    }
  } else {
    // Sixteenth off-beats first, then eighths. Each moves to the nearest beat, or goes if that beat is taken.
    const off = p.steps.filter((s) => s.index % 4 !== 0).sort((a, b) => (a.index % 2) - (b.index % 2) || r() - 0.5).reverse();
    const n = Math.max(1, Math.ceil(off.length * 0.4 * Math.abs(level)));
    for (const s of off.slice(0, n)) {
      const beat = Math.round(s.index / 4) * 4;
      const to = beat >= len ? beat - 4 : beat;
      if (occupied(to, s.pitch)) p.steps.splice(p.steps.indexOf(s), 1);
      else s.index = to;
    }
    // Keep the part from emptying out.
    if (!p.steps.length && off.length) p.steps.push({ ...off[0], index: 0 });
  }
  dedupe(p);
}

// Brightness: play harder or softer. Drums also open or close the hi-hats.
function brightness(p: Part, level: number) {
  if (!level) return;
  const shift = (v: Velocity, by: number) => VELOCITIES[Math.max(0, Math.min(VELOCITIES.length - 1, VELOCITIES.indexOf(v) + by))];
  for (const s of p.steps) s.velocity = shift(s.velocity, level);
  if (p.instrument === "drums" && Math.abs(level) === 2) {
    for (const s of p.steps) {
      if (level > 0 && s.pitch === 42 && s.index % 4 === 2) s.pitch = 46;
      if (level < 0 && s.pitch === 46) s.pitch = 42;
    }
    dedupe(p);
  }
}

// Mood shapes the line without moving notes between steps, pitches overall or loudness:
// happy rises, sad falls (same notes, new order), calm and dreamy hold notes longer, tense plays them short.
function mood(p: Part, m: Mood) {
  if (m === "unchanged") return;
  if ((m === "happy" || m === "sad") && p.instrument !== "drums" && mono(p.instrument)) {
    const pitches = p.steps.map((s) => s.pitch).sort((a, b) => (m === "happy" ? a - b : b - a));
    const sorted = [...p.steps].sort((a, b) => a.index - b.index);
    sorted.forEach((s, i) => (s.pitch = pitches[i]));
  }
  if (m === "calm" || m === "dreamy") for (const s of p.steps) s.length = m === "dreamy" ? "half" : "quarter";
  if (m === "tense") for (const s of p.steps) s.length = "sixteenth";
}

export interface Composed {
  part: Part;
  changes: string[]; // anything the checker still had to fix (should be empty)
}

// Apply an edit to one part. The checker runs last, so what plays is always valid.
export function compose(
  current: Part,
  edit: Edit,
  ctx: { key: Key; others: Partial<Record<Instrument, Part>>; seed: number },
): Composed {
  const r = rng(ctx.seed);
  const p = clone(current);
  register(p, edit.register, ctx.key, r);
  density(p, edit.density, ctx.key, r);
  swing(p, edit.swing, r);
  brightness(p, edit.brightness);
  mood(p, edit.mood);
  // Keep every pitch in key (density adds neighbours from the scale already; this is a guard).
  if (p.instrument !== "drums") for (const s of p.steps) if (!inKey(s.pitch, ctx.key)) s.pitch = scaleMove(s.pitch, 0, scale(p.instrument, ctx.key)) ?? s.pitch;
  dedupe(p);
  fitLengths(p);
  avoidClashes(p, ctx.key, ctx.others, edit.register);
  dedupe(p);
  const check = checkPart(JSON.stringify({ reply: "", ...p }), p.instrument, { key: ctx.key, others: ctx.others });
  if (!check.part) return { part: current, changes: [check.reason ?? "rejected"] };
  return { part: check.part, changes: check.changes.map((c) => c.message) };
}

// What each setting measures, used by the tests and the chat's "what changed" line.
export function measure(part: Part, setting: Setting): number {
  switch (setting) {
    case "density":
      return onsetsPerBar(part);
    case "register":
      return meanPitch(part);
    case "swing":
      return offbeatShare(part);
    case "brightness":
      return part.steps.length ? part.steps.reduce((n, s) => n + VELOCITY_GAIN[s.velocity], 0) / part.steps.length : 0;
  }
}
