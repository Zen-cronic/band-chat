// A band member rewrites their part. Runs on this computer through Chrome's built-in model
// (Gemini Nano, via the Prompt API) using Firebase AI Logic hybrid inference.

import { getGenerativeModel, InferenceMode, type GenerativeModel } from "firebase/ai";
import { ai } from "./firebase.ts";
import { modelName } from "./models.ts";
import { jamPrompt, type JamPromptInput } from "./prompts.ts";
import { partSchema } from "../music/schema.ts";
import type { Instrument } from "../music/theory.ts";

export type JamMode = "prefer_on_device" | "only_on_device" | "only_in_cloud";
export type OnDeviceStatus = "available" | "downloadable" | "downloading" | "unavailable" | "unsupported";

export interface JamAnswer {
  raw: string;
  source: "on_device" | "in_cloud";
  model: string; // what to show: "Gemini Nano in Chrome" or the cloud model name
  ms: number;
}

const CREATE_OPTIONS = {
  expectedInputs: [{ type: "text" as const, languages: ["en"] }],
  expectedOutputs: [{ type: "text" as const, languages: ["en"] }],
};

interface BuiltInModel {
  availability(options?: unknown): Promise<string>;
}

// Diagnostic only: whether Chrome's built-in model is on this computer. Inference goes through Firebase AI Logic.
export async function onDeviceStatus(): Promise<OnDeviceStatus> {
  const builtIn = (globalThis as { LanguageModel?: BuiltInModel }).LanguageModel;
  if (!builtIn) return "unsupported";
  try {
    return (await builtIn.availability(CREATE_OPTIONS)) as OnDeviceStatus;
  } catch {
    return "unavailable";
  }
}

const MODE: Record<JamMode, InferenceMode> = {
  prefer_on_device: InferenceMode.PREFER_ON_DEVICE,
  only_on_device: InferenceMode.ONLY_ON_DEVICE,
  only_in_cloud: InferenceMode.ONLY_IN_CLOUD,
};

const cache = new Map<string, GenerativeModel>();

async function memberModel(instrument: Instrument, mode: JamMode): Promise<{ model: GenerativeModel; cloud: string }> {
  const cloud = await modelName("bandchat_jam_cloud_model");
  const k = `${instrument}:${mode}:${cloud}`;
  let model = cache.get(k);
  if (!model) {
    model = getGenerativeModel(ai, {
      mode: MODE[mode],
      onDeviceParams: { createOptions: CREATE_OPTIONS, promptOptions: { responseConstraint: partSchema(instrument, "device") } },
      inCloudParams: {
        model: cloud,
        generationConfig: { responseMimeType: "application/json", responseJsonSchema: partSchema(instrument, "cloud"), temperature: 1 },
      },
    });
    cache.set(k, model);
  }
  return { model, cloud };
}

export async function askMember(input: JamPromptInput, mode: JamMode): Promise<JamAnswer> {
  const started = performance.now();
  const { model, cloud } = await memberModel(input.instrument, mode);
  const result = await model.generateContent(jamPrompt(input));
  const source = result.response.inferenceSource === "on_device" ? "on_device" : "in_cloud";
  return {
    raw: result.response.text(),
    source,
    model: source === "on_device" ? "Gemini Nano in Chrome" : cloud,
    ms: Math.round(performance.now() - started),
  };
}
