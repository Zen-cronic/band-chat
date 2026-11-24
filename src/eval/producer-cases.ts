// The fixed cases for the Producer's on-device measurement (pre-registered before the first run).
// Pure: the page and the scorer build the same inputs from here.
import { compose, NO_EDIT, type Edit } from "../music/compose.ts";
import { SEED_KEY, SEED_PARTS, LOOP_BARS } from "../music/seed.ts";
import type { Instrument, Key } from "../music/theory.ts";
import type { Part } from "../music/schema.ts";
import type { ProducerPromptInput } from "../ai/prompts.ts";

export interface ProducerCase {
  id: string;
  input: ProducerPromptInput;
}

const CHANGES: Partial<Record<Instrument, Edit>> = {
  drums: { ...NO_EDIT, density: 2, swing: 1 },
  bass: { ...NO_EDIT, register: -1 },
  lead: { ...NO_EDIT, density: 1 },
  keys: { ...NO_EDIT, mood: "calm" },
};

function changedParts(key: Key): Record<Instrument, Part> {
  const parts = { ...SEED_PARTS };
  for (const [i, edit] of Object.entries(CHANGES) as [Instrument, Edit][]) {
    const { [i]: _self, ...others } = parts;
    parts[i] = compose(parts[i], edit, { key, others, seed: 1 }).part;
  }
  return parts;
}

export function producerCases(): ProducerCase[] {
  const key = SEED_KEY;
  const seed = [80, 88, 92, 100, 112].map((tempo, n) => ({
    id: `P0${n + 1}`,
    input: { key, tempo, loopBars: LOOP_BARS, parts: SEED_PARTS },
  }));
  const requests = ["a short calm song", "build up to a big chorus", "keep it chill for a rainy walk to school", undefined, "end with just the drums"];
  const parts = changedParts(key);
  const changed = [84, 92, 96, 104, 120].map((tempo, n) => ({
    id: n === 4 ? "P10" : `P0${n + 6}`,
    input: { key, tempo, loopBars: LOOP_BARS, parts, request: requests[n] },
  }));
  return [...seed, ...changed];
}
