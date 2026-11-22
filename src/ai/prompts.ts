// Prompt text for the Producer (cloud). Pure functions, no SDK.
// House style for anything the models write on screen: short, plain words, no emoji, no semicolons, no middle dots.

import { keyName, noteName, pitchesInKey, secondsPerBar, SPECS, DRUM_SOUNDS, type Instrument, type Key } from "../music/theory.ts";
import type { Part } from "../music/schema.ts";
import { meanPitch, onsetsPerBar } from "../music/analysis.ts";

export const ROLE: Record<Instrument, string> = { drums: "drums", bass: "bass", keys: "keys (chords)", lead: "the melody" };

export const HOUSE_STYLE = "No emoji, no semicolons, no lists.";

function describe(part: Part): string {
  const n = Math.round(onsetsPerBar(part));
  if (part.instrument === "drums") {
    const sounds = [...new Set(part.steps.map((s) => DRUM_SOUNDS[s.pitch]))].join(", ");
    return `${n} hits a bar (${sounds})`;
  }
  const notes = [...new Set(part.steps.map((s) => noteName(s.pitch)))].slice(0, 6).join(" ");
  return `${n} notes a bar, around ${noteName(Math.round(meanPitch(part)))} (${notes})`;
}

const compact = (part: Part) =>
  JSON.stringify({ bars: part.bars, steps: part.steps.map((s) => [s.index, s.pitch, s.length, s.velocity]) });

export interface ProducerPromptInput {
  key: Key;
  tempo: number;
  loopBars: number;
  parts: Record<Instrument, Part>;
  request?: string;
}

export function producerPrompt(input: ProducerPromptInput): string {
  const { key, tempo, loopBars, parts, request } = input;
  const bar = secondsPerBar(tempo).toFixed(2);
  const members = (Object.keys(parts) as Instrument[]).map((i) => `- ${i}: ${describe(parts[i])}`).join("\n");
  return [
    `You are the producer for a four-piece band: drums, bass, keys and melody (called "lead"). They have a ${loopBars}-bar loop in ${keyName(key)} at ${tempo} BPM.`,
    `Turn the loop into a finished song plan with 3 to 6 sections. Section names: intro, verse, prechorus, chorus, bridge, breakdown, drop, outro. For each section give its length in bars (a multiple of ${loopBars}), which instruments play, the energy (low, medium or high), and whether the drums play a fill into the next section. Build up and come back down, so not every member plays in every section.`,
    `The whole song lasts between 45 and 120 seconds. One bar is ${bar} seconds.`,
    `Keep the key as "${keyName(key)}" and the tempo as ${tempo}.`,
    `Give the song a short title of 2 to 4 words about everyday life, like school, work, shopping, friends or going out.`,
    `In "reply", tell the band what you did in one short friendly sentence. ${HOUSE_STYLE}`,
    ``,
    `What each member plays now:`,
    members,
    request ? `\nThe band asked: "${request.replace(/"/g, "'")}"` : "",
  ]
    .join("\n")
    .trim();
}
