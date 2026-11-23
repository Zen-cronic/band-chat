// Reads a message on this computer: Chrome's built-in model, through Firebase AI Logic hybrid inference,
// answers with an edit request constrained by a JSON schema. It falls back to the cloud model when the
// built-in model isn't there (or always uses one side, if asked).

import { getGenerativeModel, InferenceMode, type GenerativeModel } from "firebase/ai";
import { ai } from "./firebase.ts";
import { modelName } from "./models.ts";
import { editPrompt, editSchema } from "./intent-prompt.ts";
import { onDeviceStatus, type JamMode } from "./jam.ts";
import { cloudQueue, type WaitListener } from "./cloud-queue.ts";
import { nativeAI } from "./native-bridge.ts";

export interface EditAnswer {
  raw: string;
  source: "on_device" | "in_cloud";
  model: string;
  ms: number;
}

const CREATE_OPTIONS = {
  expectedInputs: [{ type: "text" as const, languages: ["en"] }],
  expectedOutputs: [{ type: "text" as const, languages: ["en"] }],
};

const MODE: Record<JamMode, InferenceMode> = {
  prefer_on_device: InferenceMode.PREFER_ON_DEVICE,
  only_on_device: InferenceMode.ONLY_ON_DEVICE,
  only_in_cloud: InferenceMode.ONLY_IN_CLOUD,
};

const cache = new Map<string, GenerativeModel>();

async function editModel(mode: JamMode): Promise<{ model: GenerativeModel; cloud: string }> {
  const cloud = await modelName("bandchat_jam_cloud_model");
  const k = `${mode}:${cloud}`;
  let model = cache.get(k);
  if (!model) {
    model = getGenerativeModel(ai, {
      mode: MODE[mode],
      onDeviceParams: { createOptions: CREATE_OPTIONS, promptOptions: { responseConstraint: editSchema("device") } },
      inCloudParams: {
        model: cloud,
        generationConfig: { responseMimeType: "application/json", responseJsonSchema: editSchema("cloud") },
      },
    });
    cache.set(k, model);
  }
  return { model, cloud };
}

export async function askEdit(message: string, mode: JamMode, onWait?: WaitListener): Promise<EditAnswer> {
  const started = performance.now();
  // Inside the phone app: the app reads the message in the cloud with its own Firebase AI Logic SDK.
  const native = nativeAI();
  if (native) {
    const raw = await cloudQueue.run(() => native.ask("edit", editPrompt(message)), onWait);
    return { raw, source: "in_cloud", model: native.model("edit"), ms: Math.round(performance.now() - started) };
  }
  const { model, cloud } = await editModel(mode);
  // Calls that will go to the cloud wait their turn under the free tier's limit. On-device calls never wait.
  const goesToCloud = mode === "only_in_cloud" || (mode === "prefer_on_device" && (await onDeviceStatus()) !== "available");
  const call = () => model.generateContent(editPrompt(message));
  const result = goesToCloud ? await cloudQueue.run(call, onWait) : await call();
  const source = result.response.inferenceSource === "on_device" ? "on_device" : "in_cloud";
  return {
    raw: result.response.text(),
    source,
    model: source === "on_device" ? "Gemini Nano in Chrome" : cloud,
    ms: Math.round(performance.now() - started),
  };
}

// Starts (and if needed downloads) Chrome's built-in model for this mode. Must run after a user gesture,
// for example the first Play. Progress is 0 to 1. Does nothing when the mode never uses the device.
export async function warmDeviceModel(mode: JamMode, onProgress?: (progress: number) => void): Promise<void> {
  const { model } = await editModel(mode);
  await model.initializeDeviceModel(onProgress);
}

// Opens Chrome's built-in model ahead of the first message so that message doesn't pay the start-up time.
// Its own ONLY_ON_DEVICE model with the same options: it can never go to the cloud. Not a reply: no log, no trace.
let warmed: Promise<void> | undefined;
export function warmSession(): Promise<void> {
  warmed ??= (async () => {
    const model = getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_ON_DEVICE,
      onDeviceParams: { createOptions: CREATE_OPTIONS, promptOptions: { responseConstraint: editSchema("device") } },
    });
    await model.generateContent(editPrompt("warm up"));
  })().catch(() => {
    warmed = undefined;
  });
  return warmed;
}
