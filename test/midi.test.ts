import { test } from "node:test";
import assert from "node:assert/strict";
import { songToMidi, midiFileName } from "../src/music/midi.ts";
import { SEED_PARTS, SEED_TEMPO, LOOP_BARS } from "../src/music/seed.ts";
import type { Arrangement } from "../src/music/schema.ts";

// A small reader for what we wrote: chunk types, track count, and note-on events per track.
function read(bytes: Uint8Array) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(...bytes.slice(at, at + 4));
  assert.equal(tag(0), "MThd");
  const tracks = dv.getUint16(10);
  const division = dv.getUint16(12);
  let at = 14;
  const noteOns: number[] = [];
  let maxTick = 0;
  for (let t = 0; t < tracks; t++) {
    assert.equal(tag(at), "MTrk");
    const len = dv.getUint32(at + 4);
    let p = at + 8;
    const end = p + len;
    let tick = 0;
    let ons = 0;
    let running = 0;
    while (p < end) {
      let delta = 0;
      let b: number;
      do {
        b = bytes[p++];
        delta = (delta << 7) | (b & 0x7f);
      } while (b & 0x80);
      tick += delta;
      let status = bytes[p];
      if (status & 0x80) p++;
      else status = running;
      running = status;
      if (status === 0xff) {
        p++; // meta type
        let l = 0;
        do {
          b = bytes[p++];
          l = (l << 7) | (b & 0x7f);
        } while (b & 0x80);
        p += l;
      } else if ((status & 0xf0) === 0xc0) p += 1;
      else {
        if ((status & 0xf0) === 0x90 && bytes[p + 1] > 0) ons++;
        p += 2;
      }
    }
    assert.equal(p, end);
    noteOns.push(ons);
    maxTick = Math.max(maxTick, tick);
    at = end;
  }
  assert.equal(at, bytes.length);
  return { tracks, division, noteOns, maxTick };
}

test("the loop exports as a 5-track MIDI file, the loop written four times", () => {
  const f = read(songToMidi({ title: "Walk to school", tempo: SEED_TEMPO, parts: SEED_PARTS, loopBars: LOOP_BARS }));
  assert.equal(f.tracks, 5);
  assert.equal(f.division, 480);
  // lead, keys, bass, drums: notes per loop times the repeats in 8 bars
  const per8 = (n: number, bars: number) => n * (8 / bars);
  assert.deepEqual(f.noteOns.slice(1), [
    per8(SEED_PARTS.lead.steps.length, SEED_PARTS.lead.bars),
    per8(SEED_PARTS.keys.steps.length, SEED_PARTS.keys.bars),
    per8(SEED_PARTS.bass.steps.length, SEED_PARTS.bass.bars),
    per8(SEED_PARTS.drums.steps.length, SEED_PARTS.drums.bars),
  ]);
});

test("a song follows its sections: who plays, how long, and drum fills", () => {
  const a: Arrangement = {
    title: "Lunch break",
    key: "D minor",
    tempo: SEED_TEMPO,
    reply: "",
    sections: [
      { name: "intro", bars: 2, instruments: ["keys"], energy: "low", fill: false },
      { name: "chorus", bars: 4, instruments: ["drums", "bass", "keys", "lead"], energy: "high", fill: true },
    ],
  };
  const f = read(songToMidi({ title: a.title, tempo: a.tempo, parts: SEED_PARTS, arrangement: a, loopBars: LOOP_BARS }));
  assert.equal(f.noteOns[1], SEED_PARTS.lead.steps.length * 2); // lead only in the 4-bar chorus
  assert.equal(f.noteOns[2], SEED_PARTS.keys.steps.length * 3); // keys in all 6 bars
  assert.ok(f.noteOns[4] > 0);
  assert.ok(f.maxTick <= 6 * 16 * 120);
  assert.equal(midiFileName("Lunch break!"), "lunch-break.mid");
});
