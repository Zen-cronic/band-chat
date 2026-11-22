// The jam loop: a message goes to one member (or everyone), the model proposes a part,
// the validator decides, and the engine plays what passed.

import { askMember, type JamAnswer, type JamMode } from "./ai/jam.ts";
import { askProducer } from "./ai/producer.ts";
import { describeError, plainError } from "./ai/describe-error.ts";
import { BandEngine } from "./music/engine.ts";
import { checkArrangement, checkPart, type ArrangementCheck, type PartCheck } from "./music/validator.ts";
import { describeChange, similarity, SAME_PART_THRESHOLD } from "./music/analysis.ts";
import { BAND, LOOP_BARS, SEED_KEY, SEED_PARTS, SEED_TEMPO, type Member } from "./music/seed.ts";
import type { Instrument, Key } from "./music/theory.ts";
import type { Part } from "./music/schema.ts";

export interface MemberResult {
  member: Member;
  message: string;
  answer?: JamAnswer;
  check?: PartCheck;
  before: Part;
  after: Part; // what plays now (the old part when rejected)
  summary: string[];
  retried: boolean; // the first answer repeated the part, so we asked once more
  same: boolean; // still the same part after the second try
  ms: number; // total model time over both tries
  error?: string;
}

export interface ProducerResult {
  check?: ArrangementCheck;
  model?: string;
  ms?: number;
  error?: string;
}

export interface LogEntry {
  at: string;
  instrument: Instrument;
  message: string;
  source?: string;
  ms?: number;
  status: string;
  changes: string[];
  notesIn?: number;
  notesChanged?: number;
  retried: boolean;
  same?: boolean;
  similarity?: number;
  raw?: string;
}

export type Target = Instrument | "everyone" | "producer";

const ALIASES: Record<string, Target> = {
  everyone: "everyone",
  band: "everyone",
  all: "everyone",
  producer: "producer",
};
for (const m of BAND) {
  ALIASES[m.name.toLowerCase()] = m.instrument;
  ALIASES[m.instrument] = m.instrument;
  ALIASES[m.role.toLowerCase()] = m.instrument;
}
ALIASES.melody = "lead";
ALIASES.drummer = "drums";

// "@gus more hi-hats", "everyone: Friday night out", "@producer make it a song"
export function parseMessage(text: string): { target: Target; message: string } {
  const t = text.trim();
  const at = /^@(\w+)[\s,:]*(.*)$/s.exec(t);
  if (at && ALIASES[at[1].toLowerCase()]) return { target: ALIASES[at[1].toLowerCase()], message: at[2].trim() || t };
  const colon = /^(\w+)\s*:\s*(.+)$/s.exec(t);
  if (colon && ALIASES[colon[1].toLowerCase()]) return { target: ALIASES[colon[1].toLowerCase()], message: colon[2].trim() };
  return { target: "everyone", message: t };
}

export class Band {
  readonly engine: BandEngine;
  readonly key: Key = SEED_KEY;
  tempo = SEED_TEMPO;
  mode: JamMode = "prefer_on_device";
  readonly log: LogEntry[] = [];

  constructor() {
    this.engine = new BandEngine(SEED_PARTS, SEED_TEMPO);
    (window as unknown as { bandLog: LogEntry[] }).bandLog = this.log;
  }

  member(instrument: Instrument): Member {
    return BAND.find((m) => m.instrument === instrument)!;
  }

  async ask(instrument: Instrument, message: string): Promise<MemberResult> {
    const member = this.member(instrument);
    const before = this.engine.part(instrument);
    const result: MemberResult = { member, message, before, after: before, summary: [], retried: false, same: false, ms: 0 };
    const entry: LogEntry = { at: new Date().toISOString(), instrument, message, status: "error", changes: [], retried: false };
    try {
      for (let take = 1; take <= 2; take++) {
        const parts = this.engine.allParts();
        const answer = await askMember({ instrument, key: this.key, tempo: this.tempo, parts, message, take: take > 1 ? take : undefined }, this.mode);
        const others = { ...parts };
        delete others[instrument];
        const check = checkPart(answer.raw, instrument, { key: this.key, others });
        result.answer = answer;
        result.check = check;
        result.ms += answer.ms;
        // A common failure: two different requests get the same part. If the part didn't really change, ask once more.
        if (check.part && take === 1 && similarity(check.part, before, "full") >= SAME_PART_THRESHOLD) {
          result.retried = true;
          continue;
        }
        break;
      }
      const check = result.check!;
      result.same = !!check.part && similarity(check.part, before, "full") >= SAME_PART_THRESHOLD;
      if (check.part) {
        result.after = check.part;
        this.engine.setPart(instrument, check.part);
      }
      result.summary = describeChange(before, result.after);
      Object.assign(entry, {
        source: result.answer?.source,
        ms: result.ms,
        same: result.same,
        similarity: check.part ? Math.round(similarity(check.part, before) * 100) / 100 : undefined,
        status: check.status,
        changes: check.status === "rejected" ? [check.reason ?? ""] : check.changes.map((c) => c.message),
        notesIn: check.notesIn,
        notesChanged: check.notesChanged,
        retried: result.retried,
        raw: result.answer?.raw,
      });
    } catch (e) {
      result.error = plainError(e);
      entry.changes = [JSON.stringify(describeError(e))];
    }
    this.log.push(entry);
    if (import.meta.env.DEV) {
      const ua = /Chrome\/(\d+)/.exec(navigator.userAgent)?.[1];
      void fetch("/__runlog", { method: "POST", body: JSON.stringify({ ...entry, chrome: ua, mode: this.mode }) }).catch(() => undefined);
    }
    return result;
  }

  async produce(request?: string): Promise<ProducerResult> {
    try {
      const answer = await askProducer({ key: this.key, tempo: this.tempo, loopBars: LOOP_BARS, parts: this.engine.allParts(), request });
      const check = checkArrangement(answer.raw, { key: this.key, tempo: this.tempo, loopBars: LOOP_BARS });
      return { check, model: answer.model, ms: answer.ms };
    } catch (e) {
      console.warn(describeError(e));
      return { error: plainError(e) };
    }
  }

  setTempo(bpm: number) {
    this.tempo = bpm;
    this.engine.setTempo(bpm);
  }
}
