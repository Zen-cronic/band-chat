// A standard MIDI file of the song (or of the loop), so the music is a file you keep and can open
// in any music app. Code only: one track per band member, drums on channel 10.

import { LENGTH_STEPS, STEPS_PER_BAR, VELOCITY_GAIN, INSTRUMENTS, type Instrument } from "./theory.ts";
import type { Arrangement, Energy, Part } from "./schema.ts";
import { ENERGY_GAIN, songNoteGain } from "./loudness.ts";

const TICKS_PER_QUARTER = 480;
const TICKS_PER_STEP = TICKS_PER_QUARTER / 4;
const FILL = [38, 48, 45, 41];

// General MIDI programs: fingered bass, electric piano, and a soft lead.
const PROGRAM: Record<Instrument, number> = { drums: 0, bass: 33, keys: 4, lead: 80 };
const CHANNEL: Record<Instrument, number> = { lead: 0, keys: 1, bass: 2, drums: 9 };
const TRACK_NAME: Record<Instrument, string> = { drums: "Drums", bass: "Bass", keys: "Keys", lead: "Melody" };

interface NoteEvent {
  at: number; // tick
  len: number; // ticks
  pitch: number;
  velocity: number; // 1-127
}

function varLen(n: number): number[] {
  const bytes = [n & 0x7f];
  while ((n >>= 7)) bytes.unshift((n & 0x7f) | 0x80);
  return bytes;
}

const u32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const u16 = (n: number) => [(n >>> 8) & 0xff, n & 0xff];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0) & 0x7f);
const chunk = (type: string, body: number[]) => [...ascii(type), ...u32(body.length), ...body];

function trackBytes(name: string, channel: number, program: number | null, notes: NoteEvent[], tempo?: number): number[] {
  const events: { at: number; bytes: number[]; order: number }[] = [];
  // The track name as UTF-8, with its byte length (a title with an accent or an emoji stays a valid file).
  const nameBytes = [...new TextEncoder().encode(name)];
  events.push({ at: 0, order: 0, bytes: [0xff, 0x03, ...varLen(nameBytes.length), ...nameBytes] });
  if (tempo) {
    const usPerQuarter = Math.round(60_000_000 / tempo);
    events.push({ at: 0, order: 0, bytes: [0xff, 0x51, 0x03, (usPerQuarter >> 16) & 0xff, (usPerQuarter >> 8) & 0xff, usPerQuarter & 0xff] });
    events.push({ at: 0, order: 0, bytes: [0xff, 0x58, 0x04, 4, 2, 24, 8] });
  }
  if (program !== null) events.push({ at: 0, order: 0, bytes: [0xc0 | channel, program] });
  for (const n of notes) {
    events.push({ at: n.at, order: 2, bytes: [0x90 | channel, n.pitch, n.velocity] });
    events.push({ at: n.at + n.len, order: 1, bytes: [0x80 | channel, n.pitch, 0] });
  }
  // Note-offs before note-ons at the same tick, so repeated notes don't cut each other off.
  events.sort((a, b) => a.at - b.at || a.order - b.order);
  const body: number[] = [];
  let last = 0;
  for (const e of events) {
    body.push(...varLen(e.at - last), ...e.bytes);
    last = e.at;
  }
  body.push(0x00, 0xff, 0x2f, 0x00);
  return chunk("MTrk", body);
}

function partNotes(part: Part, fromBar: number, bars: number, energy: Energy, players: number): NoteEvent[] {
  const out: NoteEvent[] = [];
  const loopSteps = part.bars * STEPS_PER_BAR;
  for (let bar = 0; bar < bars; bar += part.bars) {
    for (const s of part.steps) {
      const step = bar * STEPS_PER_BAR + s.index;
      if (step >= bars * STEPS_PER_BAR) continue;
      const len = Math.min(LENGTH_STEPS[s.length], loopSteps - s.index);
      out.push({
        at: (fromBar * STEPS_PER_BAR + step) * TICKS_PER_STEP,
        len: Math.max(1, len * TICKS_PER_STEP - 10),
        pitch: s.pitch,
        velocity: Math.max(1, Math.min(127, Math.round(127 * songNoteGain(VELOCITY_GAIN[s.velocity], energy, players)))),
      });
    }
  }
  return out;
}

export interface MidiInput {
  title: string;
  tempo: number;
  parts: Record<Instrument, Part>;
  arrangement?: Arrangement; // without one, the loop is written four times
  loopBars: number;
}

export function songToMidi({ title, tempo, parts, arrangement, loopBars }: MidiInput): Uint8Array<ArrayBuffer> {
  const sections = arrangement?.sections ?? [{ name: "verse" as const, bars: loopBars * 4, instruments: INSTRUMENTS, energy: "medium" as const, fill: false }];
  const notes: Record<Instrument, NoteEvent[]> = { drums: [], bass: [], keys: [], lead: [] };
  let bar = 0;
  for (const s of sections) {
    const gain = ENERGY_GAIN[s.energy];
    for (const i of s.instruments) notes[i].push(...partNotes(parts[i], bar, s.bars, s.energy, s.instruments.length));
    if (s.fill) {
      const lastBar = bar + s.bars - 1;
      notes.drums = notes.drums.filter((n) => !(n.at >= (lastBar * STEPS_PER_BAR + 12) * TICKS_PER_STEP && n.at < (lastBar + 1) * STEPS_PER_BAR * TICKS_PER_STEP));
      FILL.forEach((pitch, k) =>
        notes.drums.push({ at: (lastBar * STEPS_PER_BAR + 12 + k) * TICKS_PER_STEP, len: TICKS_PER_STEP - 10, pitch, velocity: Math.round(108 * gain) }),
      );
    }
    bar += s.bars;
  }
  const order: Instrument[] = ["lead", "keys", "bass", "drums"];
  const tracks = [
    trackBytes(title.slice(0, 60), 0, null, [], tempo),
    ...order.map((i) => trackBytes(TRACK_NAME[i], CHANNEL[i], i === "drums" ? null : PROGRAM[i], notes[i])),
  ];
  const header = chunk("MThd", [...u16(1), ...u16(tracks.length), ...u16(TICKS_PER_QUARTER)]);
  return new Uint8Array([...header, ...tracks.flat()]);
}

export function midiFileName(title: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "band-chat";
  return `${slug}.mid`;
}
