// How the Producer asks Firebase AI Logic for a song plan. Pure (no SDK import), so it can be tested in Node.
//
// "fallback": InferenceMode.PREFER_IN_CLOUD. The cloud model plans the song as before. Only when that call fails
//   (a rate limit, "high demand", a network error) and Chrome's built-in model is ready does the SDK ask the built-in
//   model instead, under a tighter copy of the song-plan schema. The song card then says it was planned on this computer.
// "cloud": the cloud model only, exactly as before the fallback existed (the Remote Config switch turns it off).
// "device": the built-in model only, with the same options as the fallback. Used by the measurement page.

import { ARRANGEMENT_SCHEMA, SECTION_NAMES, ENERGIES } from "../music/schema.ts";
import { INSTRUMENTS } from "../music/theory.ts";

export type ProducerRoute = "fallback" | "cloud" | "device";

// The SDK's InferenceMode values (firebase/ai), written out so this file needs no SDK import.
const MODE = { fallback: "prefer_in_cloud", device: "only_on_device" } as const;

// The song plan shape for the built-in model: the cloud schema, tightened to what the checker accepts without
// repairs (3 to 6 sections, whole 2-bar loops up to 16 bars), with enums instead of number ranges.
export const DEVICE_ARRANGEMENT_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", maxLength: 40 },
    key: { type: "string", maxLength: 20 },
    tempo: { type: "integer" },
    reply: { type: "string", maxLength: 140 },
    sections: {
      type: "array",
      minItems: 3,
      maxItems: 6,
      items: {
        type: "object",
        properties: {
          name: { type: "string", enum: [...SECTION_NAMES] },
          bars: { type: "integer", enum: [2, 4, 6, 8, 10, 12, 14, 16] },
          instruments: { type: "array", minItems: 1, maxItems: 4, items: { type: "string", enum: [...INSTRUMENTS] } },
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

// Text in and out, English: the same create options as the band's messages (src/ai/intent.ts). Leaving them out
// would make the SDK ask Chrome for text and image, which can report a different availability.
export const PRODUCER_DEVICE_OPTIONS = {
  createOptions: {
    expectedInputs: [{ type: "text" as const, languages: ["en"] }],
    expectedOutputs: [{ type: "text" as const, languages: ["en"] }],
  },
  promptOptions: { responseConstraint: DEVICE_ARRANGEMENT_SCHEMA },
};

export function producerCloudConfig() {
  return { responseMimeType: "application/json", responseJsonSchema: ARRANGEMENT_SCHEMA };
}

export function producerModelParams(cloudModel: string, route: ProducerRoute) {
  if (route === "cloud") return { model: cloudModel, generationConfig: producerCloudConfig() };
  return {
    mode: MODE[route],
    onDeviceParams: PRODUCER_DEVICE_OPTIONS,
    inCloudParams: { model: cloudModel, generationConfig: producerCloudConfig() },
  };
}
