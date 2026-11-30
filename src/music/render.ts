// What a WAV file of the loop or the song plays, note by note, worked out the same way the live engine plays it
// (src/music/engine.ts, tick): the same parts, the same song sections, energy, drum fills and sparse-section lift.
// Code only and no audio here, so it runs in the tests. The engine renders it to sound with the same samples.

import { INSTRUMENTS, LENGTH_STEPS, STEPS_PER_BAR, VELOCITY_GAIN, keyName, secondsPerBar, type Instrument, type Key } from "./theory.ts";
import { ENERGY_GAIN, songNoteGain, sparseMakeupDb } from "./loudness.ts";
import type { Arrangement, Energy, Part } from "./schema.ts";

export const RENDER_TAIL_SECONDS = 2; // room for the last notes and the reverb to ring out
export const LOOP_REPEATS = 4; // the loop file plays the loop four times, like the loop's MIDI file
const FILL_HITS = [38, 48, 45, 41];

export interface RenderNote {
  time: number; // seconds from the start
  instrument: Instrument;
  pitch: number;
  duration: number; // seconds (drums ring for their own length)
  velocity: number; // 0-1
}

export interface RenderGain {
  time: number;
  instrument: Instrument;
  gain: number; // the player's make-up gain from this time on
}

export interface RenderPlan {
  bars: number;
  seconds: number; // the music, without the tail
  notes: RenderNote[];
  gains: RenderGain[];
}

export interface RenderInput {
  tempo: number;
  parts: Record<Instrument, Part>;
  loopBars: number;
  arrangement?: Arrangement; // without one, the loop is played LOOP_REPEATS times
}

export function renderPlan({ tempo, parts, loopBars, arrangement }: RenderInput): RenderPlan {
  const sixteenth = 60 / tempo / 4;
  const song = arrangement?.sections;
  const bounds: number[] = [0];
  for (const s of song ?? []) bounds.push(bounds[bounds.length - 1] + s.bars);
  const bars = song ? bounds[bounds.length - 1] : loopBars * LOOP_REPEATS;
  const notes: RenderNote[] = [];
  const gains: RenderGain[] = [];
  const makeup: Record<Instrument, number> = { drums: 1, bass: 1, keys: 1, lead: 1 };

  for (let step = 0; step < bars * STEPS_PER_BAR; step++) {
    const time = step * sixteenth;
    let active: Set<Instrument> | null = null;
    let energy: Energy | null = null;
    let gain = 1;
    let fill = false;
    if (song) {
      const bar = Math.floor(step / STEPS_PER_BAR);
      const k = bounds.findIndex((b, j) => j < bounds.length - 1 && bar >= b && bar < bounds[j + 1]);
      const s = song[k];
      active = new Set(s.instruments);
      energy = s.energy;
      gain = ENERGY_GAIN[s.energy];
      fill = s.fill && bar === bounds[k + 1] - 1 && step % STEPS_PER_BAR >= 12;
    }
    const lift = active ? 10 ** (sparseMakeupDb(active.size) / 20) : 1;
    for (const i of INSTRUMENTS) {
      const want = active && active.has(i) ? lift : 1;
      if (Math.abs(makeup[i] - want) > 1e-3) {
        makeup[i] = want;
        gains.push({ time, instrument: i, gain: want });
      }
    }
    for (const instrument of INSTRUMENTS) {
      if (fill && instrument === "drums") {
        notes.push({ time, instrument, pitch: FILL_HITS[(step % STEPS_PER_BAR) - 12], duration: 0, velocity: 0.85 * gain });
        continue;
      }
      if (active && !active.has(instrument)) continue;
      const part = parts[instrument];
      const at = step % (part.bars * STEPS_PER_BAR);
      for (const n of part.steps) {
        if (n.index !== at) continue;
        const velocity = active && energy ? songNoteGain(VELOCITY_GAIN[n.velocity], energy, active.size) : VELOCITY_GAIN[n.velocity] * gain;
        const duration = instrument === "drums" ? 0 : LENGTH_STEPS[n.length] * sixteenth * 0.95;
        notes.push({ time, instrument, pitch: n.pitch, duration, velocity });
      }
    }
  }
  return { bars, seconds: bars * secondsPerBar(tempo), notes, gains };
}

// "jamigo-loop-d-minor-92bpm.wav", or the song's title in place of "jamigo-loop".
export function wavFileName(title: string, key: Key, tempo: number): string {
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug(title) || "jamigo"}-${slug(keyName(key))}-${tempo}bpm.wav`;
}

// A 16-bit PCM WAV file from one Float32Array per channel.
export function encodeWav(channels: Float32Array[], sampleRate: number): Uint8Array<ArrayBuffer> {
  const frames = channels[0]?.length ?? 0;
  const count = channels.length;
  const dataBytes = frames * count * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const dv = new DataView(buffer);
  const ascii = (at: number, s: string) => [...s].forEach((c, k) => dv.setUint8(at + k, c.charCodeAt(0)));
  ascii(0, "RIFF");
  dv.setUint32(4, 36 + dataBytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  dv.setUint32(16, 16, true); // fmt chunk size
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, count, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * count * 2, true); // bytes a second
  dv.setUint16(32, count * 2, true); // bytes a frame
  dv.setUint16(34, 16, true); // bits a sample
  ascii(36, "data");
  dv.setUint32(40, dataBytes, true);
  let at = 44;
  for (let f = 0; f < frames; f++) {
    for (let c = 0; c < count; c++) {
      const x = Math.max(-1, Math.min(1, channels[c][f]));
      dv.setInt16(at, x < 0 ? Math.round(x * 0x8000) : Math.round(x * 0x7fff), true);
      at += 2;
    }
  }
  return new Uint8Array(buffer);
}
