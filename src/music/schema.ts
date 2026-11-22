// The Part and Arrangement shapes, and the JSON schema the Producer answers in.
// A part: instrument, bars 1-2, steps of { index 0-31, pitch in the instrument's range, length, velocity }.

import {
  INSTRUMENTS,
  type Instrument,
  type NoteLength,
  type Velocity,
} from "./theory.ts";

export interface Step {
  index: number;
  pitch: number;
  length: NoteLength;
  velocity: Velocity;
}

export interface Part {
  instrument: Instrument;
  bars: number;
  steps: Step[];
}

// What a band member sends back: a short chat line plus the part.
export interface PartReply extends Part {
  reply: string;
}

export const SECTION_NAMES = ["intro", "verse", "prechorus", "chorus", "bridge", "breakdown", "drop", "outro"] as const;
export type SectionName = (typeof SECTION_NAMES)[number];
export const ENERGIES = ["low", "medium", "high"] as const;
export type Energy = (typeof ENERGIES)[number];

export interface Section {
  name: SectionName;
  bars: number;
  instruments: Instrument[];
  energy: Energy;
  fill: boolean; // a drum fill into the next section
}

export interface Arrangement {
  title: string;
  key: string;
  tempo: number;
  sections: Section[];
  reply: string;
}

type JsonSchema = Record<string, unknown>;

export const ARRANGEMENT_SCHEMA: JsonSchema = {
  type: "object",
  properties: {
    title: { type: "string", maxLength: 40 },
    key: { type: "string" },
    tempo: { type: "integer", minimum: 40, maximum: 200 },
    reply: { type: "string", maxLength: 140 },
    sections: {
      type: "array",
      minItems: 1,
      maxItems: 10,
      items: {
        type: "object",
        properties: {
          name: { type: "string", enum: [...SECTION_NAMES] },
          bars: { type: "integer", minimum: 1, maximum: 32 },
          instruments: {
            type: "array",
            minItems: 1,
            maxItems: 4,
            items: { type: "string", enum: [...INSTRUMENTS] },
          },
          energy: { type: "string", enum: [...ENERGIES] },
          fill: { type: "boolean" },
        },
        required: ["name", "bars", "instruments", "energy", "fill"],
        additionalProperties: false,
      },
    },
  },
  required: ["title", "key", "tempo", "sections", "reply"],
  additionalProperties: false,
};
