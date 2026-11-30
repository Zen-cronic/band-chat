// Plain measurements of a part, used to say what changed and to catch "same part again".

import { STEPS_PER_BAR } from "./theory.ts";
import type { Part } from "./schema.ts";
import type { Edit } from "./compose.ts";

export function onsetsPerBar(part: Part): number {
  return new Set(part.steps.map((s) => s.index)).size / part.bars;
}

export function meanPitch(part: Part): number {
  if (!part.steps.length) return 0;
  return part.steps.reduce((n, s) => n + s.pitch, 0) / part.steps.length;
}

export function offbeatShare(part: Part): number {
  if (!part.steps.length) return 0;
  return part.steps.filter((s) => s.index % 4 !== 0).length / part.steps.length;
}

// Share of notes the two parts have in common, comparing both over the longer one's span (at least 2 bars).
// "notes" compares step and pitch only; "full" also compares length and velocity.
export function similarity(a: Part, b: Part, mode: "notes" | "full" = "notes"): number {
  const span = Math.max(2, a.bars, b.bars);
  const expand = (p: Part) => {
    const out = new Set<string>();
    for (let rep = 0; rep < span / p.bars; rep++) {
      for (const s of p.steps) {
        const at = `${s.index + rep * p.bars * STEPS_PER_BAR}:${s.pitch}`;
        out.add(mode === "full" ? `${at}:${s.length}:${s.velocity}` : at);
      }
    }
    return out;
  };
  const A = expand(a);
  const B = expand(b);
  if (!A.size && !B.size) return 1;
  let shared = 0;
  for (const x of A) if (B.has(x)) shared++;
  return shared / (A.size + B.size - shared);
}

export const SAME_PART_THRESHOLD = 0.9;

export function notesABar(n: number): string {
  return `${n} ${n === 1 ? "note" : "notes"} a bar`;
}

// With the edit, "Busier" or "Sparser" is said only when that was asked for. Other settings can move the count too
// (a bouncier part gets notes just before the beats), and once "Busier" is tapped away the card must not say it.
export function describeChange(before: Part, after: Part, edit?: Pick<Edit, "density">): string[] {
  const out: string[] = [];
  const nb = Math.round(onsetsPerBar(before));
  const na = Math.round(onsetsPerBar(after));
  if (na !== nb) {
    const word = na > nb ? "Busier" : "Sparser";
    const asked = !edit || Math.sign(edit.density) === Math.sign(na - nb);
    out.push(asked ? `${word}, ${notesABar(na)}, was ${nb}` : `${notesABar(na)}, was ${nb}`);
  }
  if (before.instrument !== "drums") {
    const d = meanPitch(after) - meanPitch(before);
    if (d >= 3) out.push("Higher");
    else if (d <= -3) out.push("Lower");
  }
  const ob = offbeatShare(before);
  const oa = offbeatShare(after);
  if (oa - ob >= 0.15) out.push("More off the beat");
  else if (ob - oa >= 0.15) out.push("More on the beat");
  if (after.bars !== before.bars) out.push(`${after.bars}-bar loop`);
  return out;
}
