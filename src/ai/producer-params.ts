// How the Producer asks Firebase AI Logic for a song plan. Pure (no SDK import), so it can be tested in Node.
//
// Two routes:
// "cloud": the cloud model only. The cloud queue paces it, and it gets PRODUCER_CLOUD_TIMEOUT_MS to answer.
// "device": Chrome's built-in model only (InferenceMode.ONLY_ON_DEVICE), under a tighter copy of the song-plan schema.
//   Used with "This computer only", as the fallback below, and by the measurement page.
//
// planSong picks between them. The cloud goes first. Only when its call fails on a rate limit, a server error, a
// network failure or the timeout, the Remote Config switch is on and the built-in model is ready, does the built-in
// model plan the song. Other cloud errors (a bad request, an App Check refusal, an unknown model name) are shown as
// they are. If the built-in model fails too, the cloud's error is the one reported.

import { ARRANGEMENT_SCHEMA, SECTION_NAMES, ENERGIES } from "../music/schema.ts";
import { INSTRUMENTS } from "../music/theory.ts";
import { retryAfterMs } from "./cloud-queue.ts";

export type ProducerRoute = "cloud" | "device";

// The SDK's InferenceMode value (firebase/ai), written out so this file needs no SDK import.
const MODE = { device: "only_on_device" } as const;

// A cloud plan that takes longer than this is given up on, so the fallback can answer. The SDK's own limit is 180 s.
export const PRODUCER_CLOUD_TIMEOUT_MS = 25_000;

// The song plan shape for the built-in model: the cloud schema, tightened so its plans need fewer repairs from the
// checker (3 to 6 sections, whole 2-bar loops up to 16 bars), with enums instead of number ranges. It doesn't hold
// the tempo, the key or the song's length of 45 to 120 seconds, so the checker can still change a plan that fits it.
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

// What a failed cloud call was, read without the SDK. Firebase AI Logic puts the HTTP status in customErrorData,
// wraps a fetch that couldn't connect in an AIError with the code "error", and lets a timeout through as an AbortError.
export type CloudFailure = "rate-limit" | "server" | "network" | "timeout" | "refused";

interface ErrorFields {
  name?: string;
  code?: string;
  customErrorData?: { status?: number };
}
const fields = (e: unknown): ErrorFields => (typeof e === "object" && e !== null ? e : {}) as ErrorFields;

export function cloudFailure(e: unknown): CloudFailure {
  const { name, code, customErrorData } = fields(e);
  const status = customErrorData?.status;
  if (status === 429 || (status === undefined && retryAfterMs(e) !== undefined)) return "rate-limit";
  if (status !== undefined && status >= 500) return "server";
  if (name === "AbortError" || name === "TimeoutError") return "timeout";
  if (status === undefined && code === "error") return "network";
  return "refused";
}

// A short tag for the trace: the HTTP status, or what happened when there is none.
export function cloudErrorTag(e: unknown): string {
  const { name, code, customErrorData } = fields(e);
  if (customErrorData?.status !== undefined) return String(customErrorData.status);
  const failure = cloudFailure(e);
  return failure === "refused" ? (code ?? name ?? "unknown") : failure;
}

export interface SongPlanCalls<T> {
  cloud(): Promise<T>; // the cloud model, through the cloud queue
  device(): Promise<T>; // Chrome's built-in model
  deviceReady(): Promise<boolean>;
  fallbackOn(): Promise<boolean>; // the Remote Config switch
  warn?(what: string, error: unknown): void;
}

export type SongPlan<T> =
  | { via: "cloud"; result: T }
  | { via: "device"; result: T } // "This computer only": the cloud is never asked
  | { via: "device-after-cloud"; result: T; cloudError: unknown };

// "This computer only" is on and the built-in model isn't ready. The chat words this from "not available".
export const DEVICE_NOT_READY = "Chrome's built-in model is not available, and This computer only is on";

export async function planSong<T>(onlyOnDevice: boolean, calls: SongPlanCalls<T>): Promise<SongPlan<T>> {
  const ready = () => calls.deviceReady().catch(() => false);
  if (onlyOnDevice) {
    if (!(await ready())) throw new Error(DEVICE_NOT_READY);
    return { via: "device", result: await calls.device() };
  }
  try {
    return { via: "cloud", result: await calls.cloud() };
  } catch (cloudError) {
    const fallBack = cloudFailure(cloudError) !== "refused" && (await calls.fallbackOn().catch(() => false)) && (await ready());
    if (!fallBack) throw cloudError;
    try {
      return { via: "device-after-cloud", result: await calls.device(), cloudError };
    } catch (deviceError) {
      calls.warn?.("Chrome's built-in model couldn't plan the song either", deviceError);
      throw cloudError;
    }
  }
}
