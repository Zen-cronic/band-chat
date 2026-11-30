import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeWav, renderPlan, wavFileName, LOOP_REPEATS, RENDER_TAIL_SECONDS } from "../src/music/render.ts";
import { songToMidi } from "../src/music/midi.ts";
import { resizePart } from "../src/music/transform.ts";
import { INSTRUMENTS, secondsPerBar, type Instrument } from "../src/music/theory.ts";
import { SEED_KEY, SEED_PARTS, SEED_TEMPO } from "../src/music/seed.ts";
import type { Arrangement, Part } from "../src/music/schema.ts";

// The WAV download: what it plays (the same notes as the MIDI file and the live band) and the file itself.

const SONG: Arrangement = {
  title: "Walk to school", key: "D minor", tempo: SEED_TEMPO, reply: "",
  sections: [
    { name: "intro", bars: 4, instruments: ["keys"], energy: "low", fill: false },
    { name: "verse", bars: 8, instruments: ["drums", "bass", "keys"], energy: "medium", fill: true },
    { name: "chorus", bars: 8, instruments: ["drums", "bass", "keys", "lead"], energy: "high", fill: false },
    { name: "outro", bars: 4, instruments: ["keys", "lead"], energy: "low", fill: false },
  ],
};

// Note-ons in a MIDI file written by songToMidi.
function midiNoteOns(bytes: Uint8Array): number {
  let n = 0;
  for (let i = 0; i + 2 < bytes.length; i++) if ((bytes[i] & 0xf0) === 0x90 && bytes[i + 2] > 0 && bytes[i + 1] < 128) n++;
  return n;
}

test("the loop file is the loop four times; the song file is every section, at the band's tempo", () => {
  for (const loopBars of [1, 2, 4]) {
    const parts = Object.fromEntries(INSTRUMENTS.map((i) => [i, resizePart(SEED_PARTS[i], loopBars)])) as Record<Instrument, Part>;
    const plan = renderPlan({ tempo: SEED_TEMPO, parts, loopBars });
    assert.equal(plan.bars, loopBars * LOOP_REPEATS);
    assert.equal(plan.seconds, plan.bars * secondsPerBar(SEED_TEMPO));
    assert.ok(plan.notes.every((n) => n.time >= 0 && n.time < plan.seconds));
  }
  const song = renderPlan({ tempo: 120, parts: SEED_PARTS, loopBars: 2, arrangement: SONG });
  assert.equal(song.bars, 24);
  assert.equal(song.seconds, 48);
});

test("the WAV plays the same notes as the MIDI file, loop and song", () => {
  const loop = renderPlan({ tempo: SEED_TEMPO, parts: SEED_PARTS, loopBars: 2 });
  const loopMidi = songToMidi({ title: "Jamigo loop", tempo: SEED_TEMPO, parts: SEED_PARTS, loopBars: 2 });
  assert.equal(loop.notes.length, midiNoteOns(loopMidi));
  const song = renderPlan({ tempo: SEED_TEMPO, parts: SEED_PARTS, loopBars: 2, arrangement: SONG });
  assert.equal(song.notes.length, midiNoteOns(songToMidi({ title: SONG.title, tempo: SEED_TEMPO, parts: SEED_PARTS, loopBars: 2, arrangement: SONG })));
  // Only the section's players play; the keys-only intro is lifted like the live engine's sparse sections.
  const intro = song.notes.filter((n) => n.time < 4 * secondsPerBar(SEED_TEMPO));
  assert.ok(intro.length > 0 && intro.every((n) => n.instrument === "keys"));
  assert.ok(song.gains.some((g) => g.time === 0 && g.instrument === "keys" && g.gain > 1));
  // The verse ends in a drum fill on its last beat.
  const lastBeat = 11 * secondsPerBar(SEED_TEMPO) + 3 * (60 / SEED_TEMPO);
  const fill = song.notes.filter((n) => n.instrument === "drums" && n.time >= lastBeat - 1e-9 && n.time < 12 * secondsPerBar(SEED_TEMPO));
  assert.deepEqual(fill.map((n) => n.pitch), [38, 48, 45, 41]);
});

test("the WAV header is a valid 16-bit PCM stereo file whose length matches the samples", () => {
  const rate = 44100;
  const seconds = renderPlan({ tempo: SEED_TEMPO, parts: SEED_PARTS, loopBars: 2 }).seconds + RENDER_TAIL_SECONDS;
  const frames = Math.round(seconds * rate);
  const left = new Float32Array(frames).map((_, k) => Math.sin(k / 10));
  const right = new Float32Array(frames).map((_, k) => (k === 0 ? 2 : k === 1 ? -2 : 0)); // clipped, not wrapped
  const bytes = encodeWav([left, right], rate);
  const dv = new DataView(bytes.buffer);
  const tag = (at: number) => String.fromCharCode(...bytes.slice(at, at + 4));
  assert.equal(tag(0), "RIFF");
  assert.equal(dv.getUint32(4, true), bytes.length - 8);
  assert.equal(tag(8), "WAVE");
  assert.equal(tag(12), "fmt ");
  assert.equal(dv.getUint16(20, true), 1); // PCM
  assert.equal(dv.getUint16(22, true), 2); // stereo
  assert.equal(dv.getUint32(24, true), rate);
  assert.equal(dv.getUint32(28, true), rate * 4);
  assert.equal(dv.getUint16(32, true), 4);
  assert.equal(dv.getUint16(34, true), 16);
  assert.equal(tag(36), "data");
  const dataBytes = dv.getUint32(40, true);
  assert.equal(dataBytes, frames * 4);
  assert.equal(bytes.length, 44 + dataBytes);
  // The length in seconds, as a player reads it: data bytes / bytes a second.
  assert.ok(Math.abs(dataBytes / (rate * 4) - seconds) < 1 / rate);
  assert.equal(dv.getInt16(44 + 2, true), 32767);
  assert.equal(dv.getInt16(44 + 6, true), -32768);
});

test("the WAV file name says the key and the tempo", () => {
  assert.equal(wavFileName("Jamigo loop", SEED_KEY, 92), "jamigo-loop-d-minor-92bpm.wav");
  assert.equal(wavFileName("Rainy Walk!", { tonic: 10, mode: "major" }, 104), "rainy-walk-bb-major-104bpm.wav");
  assert.equal(wavFileName("", SEED_KEY, 92), "jamigo-d-minor-92bpm.wav");
});
