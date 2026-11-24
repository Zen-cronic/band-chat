// Reads a message on this computer: Chrome's built-in model, through Firebase AI Logic hybrid inference,
// answers with an edit request constrained by a JSON schema. It falls back to the cloud model when the
// built-in model isn't there (or always uses one side, if asked). In "Auto", a message the built-in model fails on
// is read once in the cloud, and the reply says so.

import { getGenerativeModel, InferenceMode, type GenerativeModel } from "firebase/ai";
import { ai } from "./firebase.ts";
import { modelName } from "./models.ts";
import { editPrompt, editSchema, iphoneWhoPrompt, readEdit } from "./intent-prompt.ts";
import { onDeviceStatus, type JamMode } from "./jam.ts";
import { cloudQueue, type WaitListener } from "./cloud-queue.ts";
import { nativeAI } from "./native-bridge.ts";
import { readWithRetry } from "./edit-retry.ts";
import { describeError } from "./describe-error.ts";

export interface EditAnswer {
  raw: string;
  source: "on_device" | "in_cloud";
  model: string;
  ms: number;
  label?: string; // a full where-it-ran line, when one sentence can't say it (the iPhone split)
  cloud?: boolean; // the iPhone split: the cloud half answered too
  retried?: boolean; // Chrome's model failed on it, so the cloud read it ("Auto" only)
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
  if (native?.onDevice) return askSplit(message, native, started, onWait);
  if (native) {
    const raw = await cloudQueue.run(() => native.ask("edit", editPrompt(message)), onWait);
    return { raw, source: "in_cloud", model: native.model("edit"), ms: Math.round(performance.now() - started) };
  }
  const { model, cloud } = await editModel(mode);
  // Calls that will go to the cloud wait their turn under the free tier's limit. On-device calls never wait.
  const goesToCloud = mode === "only_in_cloud" || (mode === "prefer_on_device" && (await onDeviceStatus()) !== "available");
  const prompt = editPrompt(message);
  const read = async (m: GenerativeModel) => {
    const response = (await m.generateContent(prompt)).response;
    return { raw: response.text(), source: response.inferenceSource === "on_device" ? ("on_device" as const) : ("in_cloud" as const) };
  };
  // "Auto": if this computer's model fails on the message, the cloud reads it once (online only). The routing is
  // readWithRetry in edit-retry.ts.
  const route = await readWithRetry(mode === "prefer_on_device", !goesToCloud, {
    first: () => (goesToCloud ? cloudQueue.run(() => read(model), onWait) : read(model)),
    cloud: async () => cloudQueue.run(async () => read((await editModel("only_in_cloud")).model), onWait),
    ranOnDevice: (a) => a.source === "on_device",
    readable: (a) => readEdit(a.raw) !== undefined,
    online: () => navigator.onLine,
    warn: (what, e) => console.warn(what, describeError(e)),
  });
  const { raw, source } = route.answer;
  const ms = Math.round(performance.now() - started);
  if (route.via === "cloud-after-device") {
    return { raw, source: "in_cloud", model: cloud, ms, label: `In the cloud (${cloud}), after this computer's model didn't answer`, retried: true };
  }
  return { raw, source, model: source === "on_device" ? "Gemini Nano in Chrome" : cloud, ms };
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

// iPhone: Apple's on-device model picks who and the mood, the cloud reads how the settings move, both at once.
// With no signal, the on-device pick still lands: the member plays the same notes with the new mood.
async function askSplit(message: string, native: NonNullable<ReturnType<typeof nativeAI>>, started: number, onWait?: WaitListener): Promise<EditAnswer> {
  const [who, how] = await Promise.allSettled([
    native.ask("who", iphoneWhoPrompt(message)),
    navigator.onLine ? cloudQueue.run(() => native.ask("edit", editPrompt(message)), onWait) : Promise.reject(new Error("offline")),
  ]);
  const whoEdit = who.status === "fulfilled" ? readEdit(who.value) : undefined;
  const howEdit = how.status === "fulfilled" ? readEdit(how.value) : undefined;
  if (!whoEdit && !howEdit) throw how.status === "rejected" ? how.reason : new Error("no answer");
  const merged = {
    ...(howEdit ?? { density: 0, register: 0, swing: 0, brightness: 0, reply: "" }),
    member: whoEdit?.member ?? howEdit!.member,
    mood: whoEdit?.mood ?? howEdit!.mood,
  };
  const ms = Math.round(performance.now() - started);
  const label = whoEdit && howEdit
    ? `Who and mood on this iPhone (Apple's model), settings in the cloud (${native.model("edit")})`
    : whoEdit
      ? "Who and mood on this iPhone (Apple's model). The settings need a signal"
      : `In the cloud, ${native.model("edit")}`;
  return { raw: JSON.stringify(merged), source: whoEdit ? "on_device" : "in_cloud", model: whoEdit ? native.model("who") : native.model("edit"), ms, label, cloud: Boolean(howEdit) };
}
