// The sound engine. No AI here: bundled FluidR3 samples for bass, keys and melody, and
// synthesized drums, all driven by one 16th-note clock so every loop stays in time.

import * as Tone from "tone";
import { INSTRUMENTS, LENGTH_STEPS, STEPS_PER_BAR, VELOCITY_GAIN, noteName, type Instrument } from "./theory.ts";
import { ENERGY_GAIN, songNoteGain, sparseMakeupDb } from "./loudness.ts";
import type { Arrangement, Part, Section, Step } from "./schema.ts";
import { RENDER_TAIL_SECONDS, type RenderPlan } from "./render.ts";

type NoteListener = (instrument: Instrument, step: Step) => void;
type StepListener = (step: number, songBar: number | null) => void;
type SongListener = (event: { section: number | null; done: boolean }) => void;

const SAMPLE_NOTES: Record<Exclude<Instrument, "drums">, string[]> = {
  bass: ["C1", "Eb1", "Gb1", "A1", "C2", "Eb2", "Gb2", "A2", "C3", "Eb3", "Gb3", "A3"],
  keys: ["C3", "Eb3", "Gb3", "A3", "C4", "Eb4", "Gb4", "A4", "C5", "Eb5", "Gb5", "A5", "C6"],
  lead: ["C4", "Eb4", "Gb4", "A4", "C5", "Eb5", "Gb5", "A5", "C6", "Eb6", "Gb6", "A6", "C7"],
};


type Pitched = Exclude<Instrument, "drums">;
type SampleSet = Record<Pitched, Record<string, Tone.ToneAudioBuffer>>;
type NodeContext = { context?: Tone.BaseContext };

// The bundled samples, loaded once. The live band and the WAV export play the same decoded buffers.
async function loadSamples(): Promise<SampleSet> {
  const out = {} as SampleSet;
  for (const instrument of Object.keys(SAMPLE_NOTES) as Pitched[]) {
    const buffers = new Tone.ToneAudioBuffers({ urls: Object.fromEntries(SAMPLE_NOTES[instrument].map((n) => [n, `${n}.mp3`])), baseUrl: `${import.meta.env.BASE_URL}samples/${instrument}/` });
    out[instrument] = Object.fromEntries(SAMPLE_NOTES[instrument].map((n) => [n, buffers.get(n)]));
  }
  await Tone.loaded();
  return out;
}

function sampler(samples: SampleSet, instrument: Pitched, volume: number, ctx: NodeContext): Tone.Sampler {
  return new Tone.Sampler({ urls: samples[instrument], release: 0.6, volume, ...ctx });
}

class DrumKit {
  private kick: Tone.MembraneSynth;
  private snareFilter: Tone.Filter;
  private snare: Tone.NoiseSynth;
  private snareBody: Tone.MembraneSynth;
  private clapFilter: Tone.Filter;
  private clap: Tone.NoiseSynth;
  private hatFilter: Tone.Filter;
  private hat: Tone.NoiseSynth;
  private openHat: Tone.NoiseSynth;
  private tom: Tone.MembraneSynth;
  private rim: Tone.MembraneSynth;
  private cymbalFilter: Tone.Filter;
  private crash: Tone.NoiseSynth;
  private ride: Tone.NoiseSynth;

  constructor(out: Tone.ToneAudioNode, ctx: NodeContext = {}) {
    this.kick = new Tone.MembraneSynth({
      pitchDecay: 0.04,
      octaves: 6,
      envelope: { attack: 0.001, decay: 0.32, sustain: 0, release: 0.1 },
      volume: -4,
      ...ctx,
    });
    this.snareFilter = new Tone.Filter({ frequency: 1400, type: "highpass", ...ctx });
    this.snare = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.15, sustain: 0 }, volume: -10, ...ctx });
    this.snareBody = new Tone.MembraneSynth({ pitchDecay: 0.02, octaves: 2, envelope: { attack: 0.001, decay: 0.1, sustain: 0 }, volume: -14, ...ctx });
    this.clapFilter = new Tone.Filter({ frequency: 1600, type: "bandpass", ...ctx });
    this.clap = new Tone.NoiseSynth({ noise: { type: "pink" }, envelope: { attack: 0.002, decay: 0.12, sustain: 0 }, volume: -6, ...ctx });
    this.hatFilter = new Tone.Filter({ frequency: 7000, type: "highpass", ...ctx });
    this.hat = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.04, sustain: 0 }, volume: -16, ...ctx });
    this.openHat = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.28, sustain: 0 }, volume: -19, ...ctx });
    this.tom = new Tone.MembraneSynth({ pitchDecay: 0.03, octaves: 2.5, envelope: { attack: 0.001, decay: 0.25, sustain: 0 }, volume: -8, ...ctx });
    this.rim = new Tone.MembraneSynth({ pitchDecay: 0.005, octaves: 1, envelope: { attack: 0.001, decay: 0.04, sustain: 0 }, volume: -12, ...ctx });
    this.cymbalFilter = new Tone.Filter({ frequency: 5200, type: "highpass", ...ctx });
    this.crash = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.002, decay: 1.1, sustain: 0 }, volume: -18, ...ctx });
    this.ride = new Tone.NoiseSynth({ noise: { type: "pink" }, envelope: { attack: 0.001, decay: 0.35, sustain: 0 }, volume: -20, ...ctx });
    this.kick.connect(out);
    this.snare.chain(this.snareFilter, out);
    this.snareBody.connect(out);
    this.clap.chain(this.clapFilter, out);
    this.hat.chain(this.hatFilter, out);
    this.openHat.connect(this.hatFilter);
    this.tom.connect(out);
    this.rim.connect(out);
    this.crash.chain(this.cymbalFilter, out);
    this.ride.connect(this.cymbalFilter);
  }

  private static TOMS: Record<number, string> = { 41: "G1", 43: "B1", 45: "D2", 47: "E2", 48: "G2", 50: "B2" };

  play(pitch: number, time: number, velocity: number) {
    switch (pitch) {
      case 36:
        this.kick.triggerAttackRelease("C1", "8n", time, velocity);
        break;
      case 37:
        this.rim.triggerAttackRelease("A4", "32n", time, velocity);
        break;
      case 38:
      case 40:
        this.snare.triggerAttackRelease("16n", time, velocity);
        this.snareBody.triggerAttackRelease("G2", "16n", time, velocity);
        break;
      case 39:
        this.clap.triggerAttackRelease("16n", time, velocity);
        break;
      case 42:
      case 44:
        this.hat.triggerAttackRelease("32n", time, velocity);
        break;
      case 46:
        this.openHat.triggerAttackRelease("8n", time, velocity);
        break;
      case 49:
        this.crash.triggerAttackRelease("2n", time, velocity);
        break;
      case 51:
        this.ride.triggerAttackRelease("8n", time, velocity);
        break;
      default:
        if (DrumKit.TOMS[pitch]) this.tom.triggerAttackRelease(DrumKit.TOMS[pitch], "8n", time, velocity);
    }
  }
}

interface Voices {
  drums: DrumKit;
  bass: Tone.Sampler;
  keys: Tone.Sampler;
  lead: Tone.Sampler;
  bus: Tone.Gain;
  makeup: Record<Instrument, Tone.Gain>;
  ready: Promise<void>;
}

// The band's mix: drums and bass dry, keys and melody through a little reverb, all through one compressor.
// Built on the live context for the band, or on an offline context for a WAV file.
function buildVoices(samples: SampleSet, context?: Tone.BaseContext): Voices {
  const ctx: NodeContext = context ? { context } : {};
  const bus = new Tone.Gain({ gain: 0.9, ...ctx });
  const comp = new Tone.Compressor({ threshold: -16, ratio: 3, attack: 0.01, release: 0.2, ...ctx });
  const reverb = new Tone.Reverb({ decay: 1.6, wet: 0.16, ...ctx });
  bus.chain(comp, context ? context.destination : Tone.getDestination());
  reverb.connect(bus);
  // One make-up gain per player: 1 in the loop, raised in sparse song sections (see loudness.ts).
  const makeup: Record<Instrument, Tone.Gain> = {
    drums: new Tone.Gain({ gain: 1, ...ctx }).connect(bus),
    bass: new Tone.Gain({ gain: 1, ...ctx }).connect(bus),
    keys: new Tone.Gain({ gain: 1, ...ctx }).connect(reverb),
    lead: new Tone.Gain({ gain: 1, ...ctx }).connect(reverb),
  };
  const drums = new DrumKit(makeup.drums, ctx);
  const bass = sampler(samples, "bass", -3, ctx).connect(makeup.bass);
  const keys = sampler(samples, "keys", -9, ctx).connect(makeup.keys);
  const lead = sampler(samples, "lead", -6, ctx).connect(makeup.lead);
  return { drums, bass, keys, lead, bus, makeup, ready: reverb.ready };
}

export class BandEngine {
  private parts: Record<Instrument, Part>;
  private index: Record<Instrument, Map<number, Step[]>>;
  private pending = new Map<Instrument, Part>();
  readonly muted = new Set<Instrument>();
  private step = 0;
  private repeatId: number | undefined;
  private voices?: Voices;
  private samples?: SampleSet;
  private song: { arrangement: Arrangement; startStep: number; bounds: number[] } | null = null;
  private currentSection: number | null = null;
  private noteListeners: NoteListener[] = [];
  private stepListeners: StepListener[] = [];
  private songListeners: SongListener[] = [];
  loaded = false;

  constructor(parts: Record<Instrument, Part>, tempo: number) {
    this.parts = { ...parts };
    this.index = Object.fromEntries(INSTRUMENTS.map((i) => [i, this.indexOf(parts[i])])) as BandEngine["index"];
    Tone.getTransport().bpm.value = tempo;
  }

  private indexOf(part: Part): Map<number, Step[]> {
    const map = new Map<number, Step[]>();
    for (const s of part.steps) map.set(s.index, [...(map.get(s.index) ?? []), s]);
    return map;
  }

  onNote(fn: NoteListener) {
    this.noteListeners.push(fn);
  }
  onStep(fn: StepListener) {
    this.stepListeners.push(fn);
  }
  onSong(fn: SongListener) {
    this.songListeners.push(fn);
  }

  private running = false;
  get playing(): boolean {
    return this.running;
  }
  get tempo(): number {
    return Math.round(Tone.getTransport().bpm.value);
  }
  part(instrument: Instrument): Part {
    return this.pending.get(instrument) ?? this.parts[instrument];
  }
  allParts(): Record<Instrument, Part> {
    return Object.fromEntries(INSTRUMENTS.map((i) => [i, this.part(i)])) as Record<Instrument, Part>;
  }

  // One load at a time; a failed load is forgotten so the next Play tries again.
  private loading?: Promise<void>;
  load(): Promise<void> {
    if (this.loaded) return Promise.resolve();
    this.loading ??= this.loadVoices().catch((e) => {
      this.loading = undefined;
      throw e;
    });
    return this.loading;
  }

  private async loadVoices(): Promise<void> {
    this.samples = await loadSamples();
    const voices = buildVoices(this.samples);
    await voices.ready;
    this.voices = voices;
    this.loaded = true;
  }

  // The loop or the song as sound, rendered offline (faster than real time, nothing plays aloud) with the same
  // samples, drum kit, mix and reverb as the live band. Needs no network once the samples are loaded.
  async render(plan: RenderPlan, tempo: number, sampleRate = 44100): Promise<{ channels: Float32Array[]; sampleRate: number }> {
    await this.load();
    const context = new Tone.OfflineContext(2, plan.seconds + RENDER_TAIL_SECONDS, sampleRate);
    context.transport.bpm.value = tempo;
    const v = buildVoices(this.samples!, context);
    await v.ready;
    for (const g of plan.gains) v.makeup[g.instrument].gain.setValueAtTime(g.gain, g.time);
    for (const n of plan.notes) {
      if (n.instrument === "drums") v.drums.play(n.pitch, n.time, n.velocity);
      else v[n.instrument].triggerAttackRelease(noteName(n.pitch), n.duration, n.time, n.velocity);
    }
    const buffer = await context.render();
    const channels = buffer.toArray();
    return { channels: Array.isArray(channels) ? channels : [channels, channels], sampleRate };
  }

  // Swaps a part in on the next downbeat, so a change never lands mid-bar.
  setPart(instrument: Instrument, part: Part, now = false) {
    if (now || !this.playing) {
      this.pending.delete(instrument);
      this.parts[instrument] = part;
      this.index[instrument] = this.indexOf(part);
    } else {
      this.pending.set(instrument, part);
    }
  }

  setTempo(bpm: number) {
    Tone.getTransport().bpm.rampTo(bpm, 0.2);
  }

  setMuted(instrument: Instrument, muted: boolean) {
    if (muted) this.muted.add(instrument);
    else this.muted.delete(instrument);
  }

  async start() {
    // Play through the speaker even with the iPhone's silent switch on (WebKit's Audio Session API).
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
    await Tone.start();
    await this.load();
    if (this.playing) return;
    this.step = 0;
    const transport = Tone.getTransport();
    this.repeatId = transport.scheduleRepeat((time) => this.tick(time), "16n");
    transport.start("+0.05");
    this.running = true;
  }

  stop() {
    const transport = Tone.getTransport();
    transport.stop();
    this.running = false;
    if (this.repeatId !== undefined) transport.clear(this.repeatId);
    this.repeatId = undefined;
    for (const [i, p] of this.pending) this.setPart(i, p, true);
    this.pending.clear();
    if (this.song) {
      this.song = null;
      this.currentSection = null;
      this.songListeners.forEach((fn) => fn({ section: null, done: true }));
    }
  }

  // Plays the arranged song once from the next downbeat, then goes back to the loop.
  async playSong(arrangement: Arrangement) {
    const bounds: number[] = [];
    let bar = 0;
    for (const s of arrangement.sections) {
      bounds.push(bar);
      bar += s.bars;
    }
    bounds.push(bar);
    await this.start();
    // A new song replaces one that is still playing: close the old one first.
    if (this.song) this.stopSong();
    // Start on the first bar of the loop, so every section lines up with the parts (and the MIDI file).
    const loop = Math.max(...INSTRUMENTS.map((i) => this.parts[i].bars)) * STEPS_PER_BAR;
    const next = Math.ceil(this.step / loop) * loop;
    this.song = { arrangement, startStep: next, bounds };
  }

  stopSong() {
    this.song = null;
    this.currentSection = null;
    this.songListeners.forEach((fn) => fn({ section: null, done: true }));
  }

  private tick(time: number) {
    const v = this.voices;
    if (!v) return;
    if (this.step % STEPS_PER_BAR === 0) {
      for (const [i, p] of this.pending) {
        this.parts[i] = p;
        this.index[i] = this.indexOf(p);
      }
      this.pending.clear();
    }

    let active: Set<Instrument> | null = null;
    let energy: Section["energy"] | null = null;
    let gain = 1;
    let fill = false;
    let songBar: number | null = null;
    if (this.song && this.step >= this.song.startStep) {
      songBar = Math.floor((this.step - this.song.startStep) / STEPS_PER_BAR);
      const section = this.song.bounds.findIndex((b, k) => k < this.song!.bounds.length - 1 && songBar! >= b && songBar! < this.song!.bounds[k + 1]);
      if (section === -1) {
        this.song = null;
        this.currentSection = null;
        Tone.getDraw().schedule(() => this.songListeners.forEach((fn) => fn({ section: null, done: true })), time);
      } else {
        const s = this.song.arrangement.sections[section];
        active = new Set(s.instruments);
        gain = ENERGY_GAIN[s.energy];
        energy = s.energy;
        // A drum fill over the last beat of a section that asks for one.
        fill = s.fill && songBar === this.song.bounds[section + 1] - 1 && this.step % STEPS_PER_BAR >= 12;
        if (section !== this.currentSection) {
          this.currentSection = section;
          Tone.getDraw().schedule(() => this.songListeners.forEach((fn) => fn({ section, done: false })), time);
        }
      }
    }

    // Sparse song sections play louder per player; the loop and full sections play as written.
    const lift = active ? Tone.dbToGain(sparseMakeupDb(active.size)) : 1;
    for (const i of INSTRUMENTS) {
      const g = v.makeup[i].gain;
      const want = active && active.has(i) ? lift : 1;
      if (Math.abs(g.value - want) > 1e-3) g.setValueAtTime(want, time);
    }

    const sixteenth = Tone.Time("16n").toSeconds();
    for (const instrument of INSTRUMENTS) {
      if (this.muted.has(instrument)) continue;
      if (fill && instrument === "drums") {
        const fillHits = [38, 48, 45, 41];
        v.drums.play(fillHits[(this.step % STEPS_PER_BAR) - 12], time, 0.85 * gain);
        continue;
      }
      if (active && !active.has(instrument)) continue;
      const part = this.parts[instrument];
      const at = this.step % (part.bars * STEPS_PER_BAR);
      const notes = this.index[instrument].get(at);
      if (!notes) continue;
      (globalThis as { __bandTrace?: unknown[] }).__bandTrace?.push({ instrument, step: this.step, at, time, notes: notes.length });
      for (const n of notes) {
        // In a song, sparse sections get a loudness floor (a soft solo intro must still be heard).
        const velocity = active && energy ? songNoteGain(VELOCITY_GAIN[n.velocity], energy, active.size) : VELOCITY_GAIN[n.velocity] * gain;
        if (instrument === "drums") v.drums.play(n.pitch, time, velocity);
        else v[instrument].triggerAttackRelease(noteName(n.pitch), LENGTH_STEPS[n.length] * sixteenth * 0.95, time, velocity);
      }
      Tone.getDraw().schedule(() => this.noteListeners.forEach((fn) => fn(instrument, notes[0])), time);
    }
    const s = this.step;
    Tone.getDraw().schedule(() => this.stepListeners.forEach((fn) => fn(s, songBar)), time);
    this.step++;
  }
}
