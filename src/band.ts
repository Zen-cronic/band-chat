// The jam loop: the model on this computer reads a message into an edit request (who, and which way
// five settings move). Code writes the notes, checks them, and the engine plays what passed.

import { askEdit, type EditAnswer } from "./ai/intent.ts";
import { traced } from "./ai/trace.ts";
import type { JamMode } from "./ai/jam.ts";
import { readEdit, type EditRequest } from "./ai/intent-prompt.ts";
import { askProducer } from "./ai/producer.ts";
import { cloudErrorTag } from "./ai/producer-params.ts";
import type { WaitListener } from "./ai/cloud-queue.ts";
import { describeError, plainError } from "./ai/describe-error.ts";
import { BandEngine } from "./music/engine.ts";
import { compose, seedFrom } from "./music/compose.ts";
import { checkArrangement, type ArrangementCheck } from "./music/validator.ts";
import { describeChange } from "./music/analysis.ts";
import { BAND, LOOP_BARS, SEED_KEY, SEED_PARTS, SEED_TEMPO, type Member } from "./music/seed.ts";
import { INSTRUMENTS, sameKey, type Instrument, type Key, type LoopLength } from "./music/theory.ts";
import { resizePart, transposeBand } from "./music/transform.ts";
import type { Part } from "./music/schema.ts";

export interface PartChange {
  member: Member;
  before: Part;
  after: Part;
  summary: string[]; // plain words for what changed, measured from the notes
  fixes: string[]; // anything the checker had to fix (normally empty)
}

export interface DirectResult {
  message: string;
  answer?: EditAnswer;
  edit?: EditRequest;
  reply: string;
  changes: PartChange[];
  take: number;
  error?: string;
  // The member named at the start of the message, if any.
  named?: Instrument | "everyone";
}

export interface ProducerResult {
  check?: ArrangementCheck;
  cached?: boolean;
  model?: string;
  ms?: number;
  source?: "on_device" | "in_cloud";
  label?: string; // where it ran, when the plain "On this computer" would leave out the cloud's try
  cloud?: boolean; // the request went to the cloud, even though the plan came from this computer
  error?: string;
}

export interface LogEntry {
  at: string;
  message: string;
  source?: string;
  ms?: number;
  edit?: EditRequest;
  raw?: string;
  members: Instrument[];
  fixes: string[];
  error?: string;
}

export { parseMessage, editWords, replyFor, replyFrom, noReplyLine, producerRequest, type Target } from "./chat-words.ts";
import { replyFor } from "./chat-words.ts";

export class Band {
  readonly engine: BandEngine;
  key: Key = SEED_KEY;
  tempo = SEED_TEMPO;
  loopBars: LoopLength = LOOP_BARS;
  mode: JamMode = "prefer_on_device";
  readonly log: LogEntry[] = [];

  constructor() {
    this.engine = new BandEngine(SEED_PARTS, SEED_TEMPO);
    (window as unknown as { bandLog: LogEntry[] }).bandLog = this.log;
  }

  member(instrument: Instrument): Member {
    return BAND.find((m) => m.instrument === instrument)!;
  }

  // Code writes the notes. The same edit with a new take gives a new variation, with no model call.
  apply(edit: EditRequest, members: Instrument[], message: string, take: number): PartChange[] {
    const out: PartChange[] = [];
    for (const i of members) {
      const parts = this.engine.allParts();
      const others: Partial<Record<Instrument, Part>> = { ...parts };
      delete others[i];
      const before = parts[i];
      const { part, changes } = compose(before, edit, { key: this.key, others, seed: seedFrom(`${message}:${i}`, take) });
      this.engine.setPart(i, part);
      out.push({ member: this.member(i), before, after: part, summary: describeChange(before, part, edit), fixes: changes });
    }
    return out;
  }

  async direct(text: string, named?: Instrument | "everyone", onWait?: WaitListener): Promise<DirectResult> {
    const result: DirectResult = { message: text, reply: "", changes: [], take: 1, named };
    const entry: LogEntry = { at: new Date().toISOString(), message: text, members: [], fixes: [] };
    try {
      const answer = await traced("band_edit", () => askEdit(text, this.mode, onWait), (a, err) => ({
        inference_source: err ? "failed" : (a?.source ?? "failed"),
        mode: this.mode,
        member: named ?? "unnamed",
        ...(a?.retried ? { cloud_retry: "after_device_failed" } : {}),
      }));
      result.answer = answer;
      const edit = readEdit(answer.raw);
      Object.assign(entry, { source: answer.source, ms: answer.ms, raw: answer.raw, edit });
      if (!edit) throw new Error("the answer couldn't be read");
      // A name at the start of the message decides who plays. Otherwise the model's choice does.
      edit.member = named ?? edit.member;
      result.edit = edit;
      const members = edit.member === "everyone" ? INSTRUMENTS : [edit.member];
      result.reply = replyFor(edit);
      result.changes = this.apply(edit, members, text, 1);
      entry.members = members;
      entry.fixes = result.changes.flatMap((c) => c.fixes);
    } catch (e) {
      result.error = plainError(e);
      entry.error = JSON.stringify(describeError(e));
    }
    this.log.push(entry);
    if (import.meta.env.DEV) {
      const ua = /Chrome\/(\d+)/.exec(navigator.userAgent)?.[1];
      void fetch("/__runlog", { method: "POST", body: JSON.stringify({ ...entry, chrome: ua, mode: this.mode }) }).catch(() => undefined);
    }
    return result;
  }

  // True while this reply's parts are still the ones playing (its new part, or its old part from "Hear the old part").
  // Once a newer reply changes the same player, this reply's controls must not wind that change back.
  isCurrent(r: DirectResult): boolean {
    return r.changes.every((c) => {
      const now = this.engine.part(c.member.instrument);
      return now === c.after || now === c.before;
    });
  }

  // Another take of the same request: back to the parts from before it, then written again with a new seed.
  retake(r: DirectResult): PartChange[] {
    if (!r.edit || !this.isCurrent(r)) return r.changes;
    for (const c of r.changes) this.engine.setPart(c.member.instrument, c.before);
    r.take += 1;
    r.changes = this.apply(r.edit, r.changes.map((c) => c.member.instrument), r.message, r.take);
    return r.changes;
  }

  // One plan per song: the same parts, tempo and request never ask the cloud twice.
  private plans = new Map<string, ProducerResult>();

  async produce(request?: string, onWait?: WaitListener): Promise<ProducerResult> {
    const input = { key: this.key, tempo: this.tempo, loopBars: this.loopBars, parts: this.engine.allParts(), request };
    const cacheKey = JSON.stringify(input);
    const cached = this.plans.get(cacheKey);
    if (cached) return { ...cached, cached: true };
    try {
      const answer = await traced("band_produce", () => askProducer(input, onWait, this.mode), (a, err) => {
        // Why the cloud didn't plan it: the error that was shown, or the one the built-in model answered after.
        const cloudError = a?.cloudError ?? (err && this.mode !== "only_on_device" ? cloudErrorTag(err) : undefined);
        return { inference_source: err ? "failed" : (a?.source ?? "in_cloud"), cached: "no", ...(cloudError ? { cloud_error: cloudError } : {}) };
      });
      const check = checkArrangement(answer.raw, { key: this.key, tempo: this.tempo, loopBars: this.loopBars });
      const source = answer.source ?? "in_cloud";
      const result: ProducerResult = { check, model: answer.model, ms: answer.ms, source, label: answer.label, cloud: answer.cloud };
      // A plan from the built-in model isn't kept, so the next try asks again: the cloud first, unless "This computer only" is on.
      if (check.arrangement && source === "in_cloud") this.plans.set(cacheKey, result);
      return result;
    } catch (e) {
      console.warn(describeError(e));
      return { error: plainError(e) };
    }
  }

  setTempo(bpm: number) {
    this.tempo = bpm;
    this.engine.setTempo(bpm);
  }

  // A new key for the whole band, from the next bar. Code moves every note (src/music/transform.ts).
  setKey(key: Key): string[] {
    if (sameKey(key, this.key)) return [];
    const { parts, fixes } = transposeBand(this.engine.allParts(), this.key, key);
    this.key = key;
    this.longer.clear();
    for (const i of INSTRUMENTS) this.engine.setPart(i, parts[i]);
    return fixes;
  }

  // The parts as they were before the loop was made shorter, so going back to a longer loop gives back the bars
  // that were cut, as long as nothing changed the part in between.
  private longer = new Map<Instrument, { short: Part; full: Part }>();

  // A new loop length for every part, from the next bar: the first bars of a longer part, a shorter part repeated.
  setLoopBars(bars: LoopLength) {
    if (bars === this.loopBars) return;
    for (const i of INSTRUMENTS) {
      const now = this.engine.part(i);
      const kept = this.longer.get(i);
      const from = kept && kept.short === now ? kept.full : now;
      const next = resizePart(from, bars);
      if (bars < from.bars) this.longer.set(i, { short: next, full: from });
      else this.longer.delete(i);
      this.engine.setPart(i, next);
    }
    this.loopBars = bars;
  }
}
