// Scores edit requests against hand-written expectations. Pure functions, shared by the
// measurement script and its tests.

import { SETTINGS, type Setting } from "../music/compose.ts";
import { readEdit, isValidEdit, type EditRequest, type Member } from "../ai/intent-prompt.ts";

export type Expect = "up" | "down" | "same" | "any";

export interface EditCase {
  id: string;
  group: "plain" | "scene" | "indirect" | "band";
  message: string;
  member: Member;
  expect: Record<Setting, Expect>;
  mood: string[] | "any";
}

export interface CaseRun {
  id: string;
  raw?: string;
  source?: string;
  model?: string;
  ms?: number;
  error?: string;
}

export interface CaseScore {
  id: string;
  group: EditCase["group"];
  valid: boolean;
  memberRight: boolean;
  directionRight: boolean; // every up/down setting moved the right way
  pass: boolean; // member and direction both right
  sameLabels: number;
  sameMoved: number;
  moodRight: boolean | null;
  edit?: EditRequest;
}

export function scoreCase(c: EditCase, edit: EditRequest | undefined, valid: boolean): CaseScore {
  const out: CaseScore = {
    id: c.id,
    group: c.group,
    valid,
    memberRight: false,
    directionRight: false,
    pass: false,
    sameLabels: SETTINGS.filter((s) => c.expect[s] === "same").length,
    sameMoved: 0,
    moodRight: c.mood === "any" ? null : false,
    edit,
  };
  if (!edit) return out;
  out.memberRight = edit.member === c.member;
  out.directionRight = SETTINGS.every((s) => {
    const want = c.expect[s];
    if (want === "up") return edit[s] > 0;
    if (want === "down") return edit[s] < 0;
    return true;
  });
  out.sameMoved = SETTINGS.filter((s) => c.expect[s] === "same" && edit[s] !== 0).length;
  out.pass = out.memberRight && out.directionRight;
  if (c.mood !== "any") out.moodRight = c.mood.includes(edit.mood);
  return out;
}

export function scoreRun(cases: EditCase[], runs: CaseRun[]): CaseScore[] {
  const byId = new Map(runs.map((r) => [r.id, r]));
  return cases.map((c) => {
    const r = byId.get(c.id);
    const raw = r?.raw;
    return scoreCase(c, raw ? readEdit(raw) : undefined, raw ? isValidEdit(raw) : false);
  });
}

export function scoreEdits(cases: EditCase[], edits: EditRequest[]): CaseScore[] {
  return cases.map((c, i) => scoreCase(c, edits[i], true));
}

export interface Summary {
  n: number;
  valid: number;
  memberRight: number;
  pass: number;
  byGroup: Record<string, { n: number; pass: number }>;
  sameLabels: number;
  sameMoved: number;
  moodScored: number;
  moodRight: number;
}

export function summarize(scores: CaseScore[]): Summary {
  const byGroup: Summary["byGroup"] = {};
  for (const s of scores) {
    byGroup[s.group] ??= { n: 0, pass: 0 };
    byGroup[s.group].n++;
    if (s.pass) byGroup[s.group].pass++;
  }
  return {
    n: scores.length,
    valid: scores.filter((s) => s.valid).length,
    memberRight: scores.filter((s) => s.memberRight).length,
    pass: scores.filter((s) => s.pass).length,
    byGroup,
    sameLabels: scores.reduce((n, s) => n + s.sameLabels, 0),
    sameMoved: scores.reduce((n, s) => n + s.sameMoved, 0),
    moodScored: scores.filter((s) => s.moodRight !== null).length,
    moodRight: scores.filter((s) => s.moodRight === true).length,
  };
}

export function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

export function percentile(xs: number[], p: number): number {
  if (!xs.length) return NaN;
  const a = [...xs].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.ceil((p / 100) * a.length) - 1)];
}
